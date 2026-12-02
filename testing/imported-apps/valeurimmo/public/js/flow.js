(()=>{
  const $ = id=>document.getElementById(id);
  const root = $('property-flow');
  const words = JSON.parse(root.dataset.words);
  const lang = document.documentElement.lang;
  const street = $('street');
  const storageKey = 'valeurimmo:language-transfer';
  let selected=null,received=false,phoneReceipt='',options=[],active=-1,version=0,requestKey=window.crypto && window.crypto.randomUUID ? window.crypto.randomUUID() : root.dataset.requestKey;
  let timer,busy=false,sending=false;
  const atlas = window.PropertyAtlas({key:root.dataset.mapsKey,lang,onFailure:()=>{if (!selected && street.value.trim()) manual(words.manualHelp);}});
  function message(el,text) {
    el.textContent = text;
    el.hidden = !text;
  }
  function closeChoices() {
    options = [];
    active = -1;
    $('choices').hidden = true;
    $('matches').replaceChildren();
    street.setAttribute('aria-expanded','false');
    street.removeAttribute('aria-activedescendant');
  }
  function manual(text) {
    closeChoices();
    $('search-note').hidden = true;
    $('manual-box').hidden = false;
    message($('look-msg'),text);
  }
  function view(focus=false) {
    $('search-box').hidden = !!selected;
    $('address-block').hidden = !selected;
    $('callback').hidden = !selected;
    $('receipt').hidden = !received;
    $('lead').hidden = received;
    $('change').hidden = received;
    $('formatted').textContent = selected ? selected.address : '';
    $('map-caption').textContent = selected ? words.property+' · '+selected.address : words.preview;
    $('confirmed-phone').textContent = phoneReceipt;
    atlas.locate(selected);
    if (focus && selected) {
      if (matchMedia('(max-width:839px)').matches) {
        const target = $(selected.coords ? 'address-block' : 'callback');
        target.tabIndex = -1;
        target.focus({preventScroll:true});
        target.scrollIntoView({behavior:'auto',block:'start'});
      } else $('fullname').focus();
    }
  }
  function select(value) {
    selected=value;
    street.value=value.address;
    version++;
    closeChoices();
    view(true);
  }
  function showChoices(rows) {
    closeChoices();
    options = rows;
    if (!rows.length) return;
    rows.forEach((row,i)=>{
      const li = document.createElement('li');
      li.id = 'address-option-'+i;
      li.setAttribute('role','option');
      li.setAttribute('aria-selected','false');
      li.textContent = row.label;
      li.addEventListener('pointerdown',e=>e.preventDefault());
      li.addEventListener('click',()=>lookup(row));
      $('matches').appendChild(li);
    });
    $('choices').hidden=false;
    street.setAttribute('aria-expanded','true');
  }
  async function lookup(choice) {
    if (busy || !street.reportValidity()) return;
    const v = ++version;
    clearTimeout(timer);
    closeChoices();
    $('manual-box').hidden = true;
    $('qc').checked = false;
    const text = choice ? choice.label : street.value.trim();
    if (text.length<5 || !/\d/.test(text)) return message($('look-msg'),words.badAddress);
    street.value=text;
    busy=true;
    $('locate').disabled=true;
    $('locate').firstElementChild.textContent=words.searching;
    message($('look-msg'),'');
    try {
      const found = await atlas.resolve(text,choice);
      if (v!==version) return;
      if (found.selected) select(found.selected);
      else {
        showChoices(found.choices);
        message($('look-msg'),words.choose);
        street.focus();
      }
    } catch (err) {
      if (v!==version) return;
      if (err.message==='outside') message($('look-msg'),words.outside);
      else manual((err.message==='noResult'?words.noResult+' ':'')+words.manualHelp);
    } finally {
      busy=false;
      $('locate').disabled=false;
      $('locate').firstElementChild.textContent=words.locate;
    }
  }
  street.addEventListener('input',()=>{
    const v = ++version;
    clearTimeout(timer);
    closeChoices();
    $('qc').checked=false;
    if (!$('manual-box').hidden) {
      $('search-note').hidden=true;
      message($('look-msg'),words.manualHelp);
      return;
    }
    message($('look-msg'),'');
    $('search-note').hidden=false;
    if (street.value.trim().length<3) return;
    timer=setTimeout(async()=>{
      try {
        const rows = await atlas.suggestions(street.value.trim());
        if (v===version && document.activeElement===street) showChoices(rows);
      } catch (err) { if(v===version) closeChoices(); }
    },320);
  });
  street.addEventListener('keydown',e=>{
    if (e.key==='Escape' || e.key==='Tab') return closeChoices();
    if (!options.length) return;
    if (['ArrowDown','ArrowUp'].includes(e.key)) {
      e.preventDefault();
      active = (active+(e.key==='ArrowDown'?1:-1)+options.length)%options.length;
      [...$('matches').children].forEach((li,i)=>li.setAttribute('aria-selected',String(active===i)));
      street.setAttribute('aria-activedescendant','address-option-'+active);
    } else if (e.key==='Enter' && active>=0) {
      e.preventDefault();
      lookup(options[active]);
    }
  });
  document.addEventListener('pointerdown',e=>{if(!e.target.closest('.combobox')) closeChoices();});
  $('lookup').addEventListener('submit',e=>{e.preventDefault();lookup(null);});
  $('manual-go').addEventListener('click',()=>{
    const address = street.value.trim();
    if (address.length<7 || !/\d/.test(address) || !/,\s*[\p{L}]/u.test(address)) {
      message($('look-msg'),words.badAddress);
      return street.focus();
    }
    if (!$('qc').checked) {
      $('qc').required=true;
      return $('qc').reportValidity();
    }
    select({address,coords:null,mode:'manual'});
  });
  $('change').addEventListener('click',()=>{
    selected=null;
    version++;
    atlas.resetSession();
    $('manual-box').hidden=true;
    $('search-note').hidden=false;
    message($('look-msg'),'');
    view();
    street.focus();
    street.select();
  });
  $('lead').addEventListener('submit',async e=>{
    e.preventDefault();
    if (sending || received || !selected) return;
    const full_name = $('fullname').value.trim();
    const phone = $('phone').value.trim();
    if (full_name.length<2) {
      message($('send-msg'),words.badName);
      return $('fullname').focus();
    }
    if (!/^[+\d().\s-]{10,28}$/.test(phone) || !/^1?\d{10}$/.test(phone.replace(/\D/g,''))) {
      message($('send-msg'),words.badPhone);
      return $('phone').focus();
    }
    sending=true;
    $('send').disabled=true;
    $('change').disabled=true;
    $('phone').readOnly=true;
    $('fullname').readOnly=true;
    $('send').firstElementChild.textContent=words.saving;
    message($('send-msg'),'');
    const abort = new AbortController();
    const timeout = setTimeout(()=>abort.abort(),20000);
    try {
      if (!window.TenantSDK) throw new Error(words.retry);
      await TenantSDK.ready;
      const payload = {full_name,phone,address:selected.address,address_mode:selected.mode,confirmed_qc:selected.mode==='manual',request_key:requestKey,website:e.target.elements.website.value};
      const response = await TenantSDK.fetch('api/callback?lang='+lang,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),signal:abort.signal});
      const result = await response.json();
      if (!response.ok || result.received!==true) {
        message($('send-msg'),response.status<500 && result.error || words.retry);
        return;
      }
      received=true;
      phoneReceipt=phone;
      $('confirmed-phone').textContent=phone;
      $('receipt').hidden=false;
      $('lead').hidden=true;
      $('change').hidden=true;
      $('phone').value='';
      $('fullname').value='';
      $('receipt').focus();
      document.dispatchEvent(new Event('callback-received'));
    } catch (err) { message($('send-msg'),words.retry); }
    finally {
      clearTimeout(timeout);
      sending=false;
      $('send').disabled=false;
      $('change').disabled=false;
      $('phone').readOnly=false;
      $('fullname').readOnly=false;
      $('send').firstElementChild.textContent=words.call;
    }
  });
  document.querySelectorAll('[data-language]').forEach(a=>a.addEventListener('click',e=>{
    if (sending) {e.preventDefault();return;}
    try {
      sessionStorage.setItem(storageKey,JSON.stringify({at:Date.now(),to:a.dataset.language,street:street.value,selected,name:$('fullname').value,phone:$('phone').value,requestKey,received,phoneReceipt,manual:!$('manual-box').hidden,qc:$('qc').checked}));
    } catch (err) {}
  }));
  try {
    const draft = JSON.parse(sessionStorage.getItem(storageKey) || 'null');
    sessionStorage.removeItem(storageKey);
    if (draft && draft.to===lang && Date.now()-draft.at<600000) {
      street.value=draft.street || '';
      selected=draft.selected || null;
      $('fullname').value=draft.name || '';
      $('phone').value=draft.phone || '';
      requestKey=draft.requestKey || requestKey;
      received=!!draft.received;
      phoneReceipt=draft.phoneReceipt || '';
      if (draft.manual && !selected) manual(words.manualHelp);
      $('qc').checked=!!draft.qc;
      view();
    }
  } catch (err) {}
})();
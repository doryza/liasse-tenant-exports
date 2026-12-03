(()=>{
  const {t,draft,save,count,cookie,api,sdk}=window.Merle;
  const clothes=JSON.parse(document.getElementById('clothes').textContent);
  const el=id=>document.getElementById(id);
  const name=el('troupe'),pickup=el('pickup'),due=el('due'),msg=el('shortages');
  name.value=draft.troupe||'';
  const label=x=>clothes.find(c=>c.id===x.costume_id)?.title||x.title||t.costume;
  const fmt=d=>new Intl.DateTimeFormat(document.documentElement.lang==='fr'?'fr-FR':'en-GB',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(d+'T12:00:00Z'));
  function totals(){
    const empty=draft.lines.length===0;
    el('total').textContent=count();
    el('empty-bag').hidden=!empty;
    el('basket').querySelector('.sheet-fields').hidden=empty;
    el('basket').querySelector('.review').hidden=empty;
    el('interval').textContent=pickup.value&&due.value&&due.value>=pickup.value?t.dateFrom+' '+fmt(pickup.value)+' '+t.dateTo+' '+fmt(due.value):t.pendingDates;
    due.min=pickup.value||pickup.min;
  }
  function hideErrors(){msg.hidden=true;for(const p of document.querySelectorAll('.line-error')) p.hidden=true;}
  function showError(text){msg.textContent=text;msg.hidden=false;msg.focus();}
  function button(text,fn){const b=document.createElement('button');b.type='button';b.className='textbtn';b.textContent=text;b.onclick=fn;return b;}
  function render(){
    const list=el('lines');
    list.replaceChildren();
    for(const x of draft.lines){
      const row=el('line-template').content.firstElementChild.cloneNode(true),c=clothes.find(c=>c.id===x.costume_id);
      row.id='line-'+x.costume_id+'-'+x.size;
      const img=row.querySelector('img'),h=row.querySelector('h3'),n=row.querySelector('input');
      img.src=c?.image_url||'public/paper.svg';
      img.dataset.contentSource='costumes:image_url';
      h.textContent=label(x);
      h.dataset.contentSource='costumes:title_'+document.documentElement.lang;
      h.dataset.contentId=img.dataset.contentId=x.costume_id;
      row.querySelector('[data-s]').textContent=x.size;
      n.value=x.qty;
      n.oninput=()=>{x.qty=n.value===''?'':Number(n.value);hideErrors();save();totals();};
      row.querySelector('[data-rm]').onclick=()=>{draft.lines=draft.lines.filter(y=>y!==x);hideErrors();save();render();};
      if(!c?.published){row.querySelector('.line-error').hidden=false;row.querySelector('.line-error').textContent=t.removed;}
      list.append(row);
    }
    totals();
  }
  name.oninput=()=>{draft.troupe=name.value;save();};
  for(const f of [pickup,due]) f.onchange=()=>{cookie(f.id,f.value);hideErrors();save();totals();};
  render();
  const confirm=el('confirm-loan');
  confirm.onclick=async()=>{
    hideErrors();
    if(!name.value.trim()){showError(t.invalidTroupe);name.focus();return;}
    if(!pickup.value||!due.value||!pickup.checkValidity()||!due.checkValidity()){showError(t.invalidDates);pickup.focus();return;}
    if(!draft.lines.length||draft.lines.some(l=>!Number.isInteger(l.qty)||l.qty<1||l.qty>9999)){showError(t.invalidLines);return;}
    confirm.disabled=true;
    try {
      const payload={troupe:name.value.trim(),pickup:pickup.value,due:due.value,lines:draft.lines.map(({costume_id,size,qty})=>({costume_id,size,qty}))};
      const signature=JSON.stringify(payload);
      if(!draft.token||draft.signature!==signature) draft.token=crypto.randomUUID();
      draft.signature=signature;
      if(!save(false)) return;
      const data=await api('api/my-loans',{method:'POST',body:JSON.stringify({...payload,request_key:draft.token})},true);
      draft.lines=[];
      save();
      location.assign('confirmation/'+data.id);
    } catch(e){
      showError(e instanceof TypeError?t.network:e.message);
      for(const l of e.conflicts||[]){
        const text=label(l)+' · '+l.size+' — '+t.wanted+' : '+l.qty+' · '+t.freeCount+' : '+l.available;
        const p=document.createElement('p');
        p.textContent=text;
        msg.append(p);
        const row=el('line-'+l.costume_id+'-'+l.size);
        if(row){const err=row.querySelector('.line-error');err.hidden=false;err.textContent=text;msg.append(button(t.editQty,()=>row.querySelector('input').focus()));}
      }
      if(e.conflicts?.length) msg.append(button(t.editDates,()=>pickup.focus()));
      msg.focus();
    } finally {confirm.disabled=false;}
  };
  async function history(){
    try {
      const client=await sdk();
      if(!client.auth.isLoggedIn()) return;
      el('need-auth').hidden=true;
      const data=await api('api/my-loans',{},true),box=el('my-history');
      if(!data.loans.length){box.textContent=t.noHistory;return;}
      let shown=0;
      const more=button(t.next,append);
      function append(){more.remove();for(const r of data.loans.slice(shown,shown+10)){const a=document.createElement('a');a.href='confirmation/'+r.id;a.textContent=r.reference+' · '+r.troupe+' · '+fmt(r.pickup)+' · '+t[r.status];box.append(a);}shown+=10;if(shown<data.loans.length) box.append(more);}
      append();
    } catch(e){el('my-history').textContent=e.message||t.network;}
  }
  window.addEventListener('load',history,{once:true});
})();
(function() {
  const t = JSON.parse(document.getElementById('lexique').textContent);
  async function request(url,opts) {
    if (window.TenantSDK) {
      await TenantSDK.ready;
      return await TenantSDK.fetch(url,opts);
    }
    return await fetch(url,opts);
  }
  async function openStaff(path,replace) {
    const res = await request(path,{cache:'no-store'});
    if (!res.ok) throw new Error(t.network);
    const doc = new DOMParser().parseFromString(await res.text(),'text/html');
    const fresh = doc.getElementById('folio');
    if (!fresh || fresh.querySelector('[data-gate]')) { location.assign('personnel/connexion');return; }
    document.getElementById('folio').replaceWith(fresh);
    document.title = doc.title;
    history[replace ? 'replaceState' : 'pushState']({personnel:true},'',new URL(path,document.baseURI));
    const heading = fresh.querySelector('h1');
    if (heading) { heading.tabIndex=-1;heading.focus({preventScroll:true}); }
    window.scrollTo(0,0);
  }
  async function gate() {
    const main = document.querySelector('[data-gate]');
    if (!main || !window.TenantSDK) return;
    const result = document.getElementById('access-result');
    try {
      await TenantSDK.ready;
      if (!TenantSDK.auth.isLoggedIn()) return;
      result.textContent = t.checking;
      const res = await TenantSDK.fetch('api/personnel/acces',{cache:'no-store'});
      if (!res.ok) throw new Error(t.network);
      const data = await res.json();
      if (data.allowed) { await openStaff(main.dataset.gate,true);return; }
      result.textContent = data.identifier ? t.not_allowed : t.expired;
      if (data.identifier) {
        document.getElementById('identifier').textContent = data.identifier;
        document.getElementById('identity').hidden = false;
      }
    } catch { result.textContent = t.network; }
  }
  window.addEventListener('load',gate);
  window.addEventListener('popstate',()=>location.reload());
  function fieldError(form,key,message) {
    const field = form.elements.namedItem(key);
    field.setAttribute('aria-invalid',String(Boolean(message)));
    document.getElementById(key+'-error').textContent = message || '';
  }
  let busy = false;
  async function mutate(button,action,form) {
    if (busy) return;
    const holder = form || button;
    const live = document.querySelector('.live');
    const body = {revision:Number(holder.dataset.revision)};
    if (form) {
      body.title = form.elements.title.value.trim();
      body.stock = form.elements.stock.value.trim();
      fieldError(form,'title',!body.title || body.title.length>200 ? t.bad_title : '');
      fieldError(form,'stock',!/^\d+$/.test(body.stock) || Number(body.stock)>2147483647 ? t.bad_stock : '');
      const invalid = form.querySelector('[aria-invalid=true]');
      if (invalid) { live.textContent='';invalid.focus();return; }
    }
    busy = true;
    button.disabled = true;
    live.textContent = t.working;
    const dialog = document.getElementById('archive-dialog');
    if (dialog && dialog.open) dialog.close();
    try {
      const res = await request('api/personnel/zines/'+holder.dataset.ref+'/'+action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
      const data = await res.json();
      if (data.fields && form) {
        for (const [key,value] of Object.entries(data.fields)) fieldError(form,key,value);
        live.textContent='';
        form.querySelector('[aria-invalid=true]')?.focus();
        return;
      }
      if (!res.ok) {
        live.textContent = res.status===401 ? t.expired : data.error || t.network;
        if (res.status===409 || res.status===401) {
          const link = document.createElement('a');
          link.className='text-link';
          if (res.status === 409 && action === 'reactiver') {
            link.href='personnel/archives';
            link.textContent=t.archive_tab;
          } else {
            link.href=res.status===401 ? 'personnel/connexion' : 'personnel/zines/'+holder.dataset.ref;
            link.textContent=res.status===401 ? t.gate : t.refresh;
          }
          live.append(' ',link);
        }
        return;
      }
      if (data.go) { await openStaff(data.go,false);return; }
      document.querySelectorAll('[data-revision]').forEach(el=>{el.dataset.revision=String(data.revision);});
      form.elements.title.value=body.title;
      form.elements.stock.value=String(Number(body.stock));
      live.textContent=t.saved;
    } catch { live.textContent=t.network; }
    finally { busy=false;button.disabled=false; }
  }
  document.addEventListener('submit',function(e) {
    if (e.target.id!=='edit-zine') return;
    e.preventDefault();
    mutate(e.target.querySelector('[type=submit]'),'enregistrer',e.target);
  });
  document.addEventListener('click',async function(e) {
    const node = e.target.closest('button,a');
    if (!node) return;
    if (node.hasAttribute('data-check')) await gate();
    if (node.hasAttribute('data-logout')) {
      try { if (window.TenantSDK) {await TenantSDK.ready;await TenantSDK.auth.logout();} } finally {location.assign('.');}
      return;
    }
    if (node.hasAttribute('data-open-confirm')) document.getElementById('archive-dialog').showModal();
    if (node.hasAttribute('data-dismiss')) document.getElementById('archive-dialog').close();
    if (node.dataset.mutate) await mutate(node,node.dataset.mutate,null);
    const href = node.getAttribute('href') || '';
    if (/^personnel(?:$|[/?])/.test(href) && !href.startsWith('personnel/connexion') && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey && window.TenantSDK && TenantSDK.auth.isLoggedIn()) {
      e.preventDefault();
      try { await openStaff(href,false); } catch { location.assign(href); }
    }
  });
})();
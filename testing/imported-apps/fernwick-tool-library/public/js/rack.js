(()=>{
  const $ = s=>document.querySelector(s);
  const key = 'fernwick-tool-library:desk';
  const dialog = $('#unit-dialog');
  const picker = $('#desk-picker');
  const inventory = $('#inventory');
  const standalone = $('#standalone');
  let staff = false;
  let logged = false;
  let code = '';
  let current = standalone ? standalone.dataset.id : '';
  let sheetVersion = 0;
  let rackVersion = 0;
  let busy = false;
  let page = Number(new URL(location.href).searchParams.get('page'))||1;
  let lastTrigger;
  let lastOrigin;
  let channel;
  function notice(node,text,error=false) {
    if (!node) return;
    node.textContent = text;
    node.dataset.error = String(error);
  }
  function store(value) {
    try { if (value) sessionStorage.setItem(key,value); else sessionStorage.removeItem(key); } catch(e) {}
  }
  function role() {
    const label = $('#role-label');
    label.textContent = staff ? label.dataset.staff : label.dataset.guest;
    label.dataset.lk = staff?'t:staff':'t:guest';
    $('#open-desk').hidden = !logged || staff;
    $('#sign-out').hidden = !logged;
  }
  function closePrivate() {
    staff = false;
    code = '';
    store('');
    ++sheetVersion;
    ++rackVersion;
    if (dialog.open) dialog.close();
    if (picker.open) picker.close();
    $('#sheet-content').replaceChildren();
    if (inventory) inventory.replaceChildren();
    if (standalone) standalone.replaceChildren();
    role();
  }
  async function request(path,options={},protectedRoute=false) {
    const headers = {...options.headers};
    if (protectedRoute) headers['X-Rack-Code'] = code;
    const settings = {...options,headers,cache:'no-store',credentials:'same-origin'};
    let response;
    try {
      if (protectedRoute) {
        if (!window.TenantSDK) throw new Error();
        response = await TenantSDK.fetch(path,settings);
      } else response = await fetch(path,settings);
    } catch(e) { throw new Error('The rack is offline. Reconnect and check the unit before trying again.'); }
    if (!response.ok) {
      const body = await response.json().catch(()=>({}));
      const e = new Error(body.error || 'The change could not be saved. Reopen the unit and try again.');
      e.status = response.status;
      if ((response.status===401 || response.status===403) && staff) {
        closePrivate();
        location.replace(new URL('.',document.baseURI));
      }
      throw e;
    }
    return response;
  }
  function query() {
    const form = $('#filters');
    const params = form ? new URLSearchParams(new FormData(form)) : new URLSearchParams(location.search);
    if (!staff) params.delete('overdue');
    params.set('page',String(page));
    return params;
  }
  async function refreshRack() {
    if (!inventory) return;
    const token = ++rackVersion;
    const fragment = await request((staff?'api/desk/rack':'api/rack')+'?'+query(),{},staff);
    const html = await fragment.text();
    if (token!==rackVersion) return;
    const focusName = inventory.contains(document.activeElement) && document.activeElement.name;
    inventory.innerHTML = html;
    if (focusName && ['category','state','overdue'].includes(focusName)) $('#filters').elements[focusName]?.focus({preventScroll:true});
  }
  async function refreshUnit() {
    if (!current) return;
    const token = ++sheetVersion;
    const response = await request((staff?'api/desk/units/':'api/rack/units/')+current,{},staff);
    const html = await response.text();
    if (token!==sheetVersion) return;
    (standalone || $('#sheet-content')).innerHTML = html;
  }
  function showError(e) { notice($('#page-status'),e.message,true); }
  async function openUnit(link) {
    lastTrigger = link;
    lastOrigin = {id:link.dataset.unit,surface:link.closest('.slots')?'.slots':'.ledger'};
    current = lastOrigin.id;
    $('#sheet-content').replaceChildren();
    notice($('#sheet-status'),'Reading unit sheet…');
    dialog.showModal();
    try { await refreshUnit(); notice($('#sheet-status'),''); }
    catch(e) { notice($('#sheet-status'),e.message,true); }
  }
  dialog.addEventListener('close',()=>{
    ++sheetVersion;
    current = standalone ? standalone.dataset.id : '';
    $('#sheet-content').replaceChildren();
    let target = lastTrigger?.isConnected ? lastTrigger : null;
    if (!target && lastOrigin) {
      target = inventory?.querySelector(lastOrigin.surface+' [data-unit="'+CSS.escape(lastOrigin.id)+'"]');
      if (!target && lastOrigin.surface==='.ledger') target = $('#filters select');
    }
    target?.focus({preventScroll:true});
    lastTrigger = null;
    lastOrigin = null;
  });
  function buttons(disabled) {
    document.querySelectorAll('.circulation button').forEach(b=>{b.disabled=disabled;});
  }
  async function circulate(action,form) {
    if (busy || !staff || !current) return;
    const section = (standalone || $('#sheet-content')).querySelector('[data-revision]');
    if (!section) return;
    const target = standalone ? $('#standalone-status') : $('#sheet-status');
    const data = form ? Object.fromEntries(new FormData(form)) : {};
    data.action = action;
    data.revision = Number(section.dataset.revision);
    busy = true;
    buttons(true);
    notice(target,'Saving the change…');
    let result;
    try {
      result = await (await request('api/desk/units/'+section.dataset.record+'/action',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)},true)).json();
      await Promise.all([refreshRack(),refreshUnit()]);
      notice(target,result.message);
      channel?.postMessage('changed');
      if (dialog.open) dialog.scrollTo(0,0);
    } catch(e) {
      if (e.status===409) await Promise.all([refreshRack(),refreshUnit()]).catch(()=>{});
      notice(target,result?'Saved. Reopen the sheet to read the updated rack.':e.message,true);
    } finally { busy = false; buttons(false); }
  }
  document.addEventListener('click',e=>{
    const link = e.target.closest('[data-unit]');
    if (link && !e.ctrlKey && !e.metaKey && !e.shiftKey) { e.preventDefault(); openUnit(link); return; }
    const close = e.target.closest('[data-dismiss]');
    if (close) document.getElementById(close.dataset.dismiss).close();
    const action = e.target.closest('[data-action]');
    if (action) circulate(action.dataset.action,null);
    const clear = e.target.closest('[data-clear]');
    const next = e.target.closest('[data-page]');
    if (clear || next) {
      e.preventDefault();
      if (clear) {
        for (const el of $('#filters').elements) { if (el.tagName==='SELECT') el.value=''; if (el.type==='checkbox') el.checked=false; }
      }
      page = next?Number(next.dataset.page):1;
      refreshRack().catch(showError);
    }
  });
  document.addEventListener('change',e=>{
    if (e.target.closest('#filters')) { page=1; refreshRack().catch(showError); }
  });
  document.addEventListener('submit',e=>{
    if (e.target.matches('[data-circulate]')) { e.preventDefault(); circulate(e.target.dataset.circulate,e.target); }
    if (e.target.id==='filters') { e.preventDefault(); page=1; refreshRack().catch(showError); }
  });
  async function enter(value) {
    code = String(value).trim().toUpperCase();
    await request('api/desk/access',{},true);
    staff = true;
    store(code);
    role();
    if (picker.open) picker.close();
    await Promise.all([refreshRack(),refreshUnit()]);
  }
  $('#choose-desk').addEventListener('click',async e=>{
    const button = e.currentTarget;
    button.disabled = true;
    notice($('#pick-status'),'');
    try { await enter($('#rack-code').value); }
    catch(err) { notice(picker.open?$('#pick-status'):$('#page-status'),err.message,true); }
    finally { button.disabled=false; }
  });
  $('#rack-code').addEventListener('keydown',e=>{if (e.key==='Enter') $('#choose-desk').click();});
  $('#open-desk').addEventListener('click',()=>{notice($('#pick-status'),'');picker.showModal();});
  $('#sign-out').addEventListener('click',async()=>{
    logged = false;
    closePrivate();
    try { if (window.TenantSDK) await TenantSDK.auth.logout(); }
    finally { channel?.postMessage('signed-out'); location.replace(new URL('.',document.baseURI)); }
  });
  try {
    channel = new BroadcastChannel('fernwick-rack-updates');
    channel.addEventListener('message',e=>{
      if (e.data==='signed-out' && logged) { logged=false; closePrivate(); location.reload(); }
      if (e.data==='changed') refreshRack().catch(showError);
    });
  } catch(e) {}
  window.addEventListener('pageshow',e=>{if(e.persisted) location.reload();});
  document.addEventListener('visibilitychange',()=>{
    if (document.hidden) return;
    if (logged && window.TenantSDK && !TenantSDK.auth.isLoggedIn()) { closePrivate(); location.reload(); return; }
    refreshRack().catch(showError);
  });
  async function start() {
    try {
      await request('api/rack/initialize',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({zone:Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC'})});
      if (!window.TenantSDK) return;
      await TenantSDK.ready;
      logged = TenantSDK.auth.isLoggedIn();
      role();
      if (!logged) { store(''); return; }
      let remembered = '';
      try { remembered=sessionStorage.getItem(key)||''; } catch(e) {}
      if (remembered) await enter(remembered);
      else picker.showModal();
    } catch(e) { showError(e); }
  }
  start();
})();
(()=>{
  const C=window.Comptoir;
  if(!C) return;
  const {t}=C;
  const account=document.getElementById('account-list');
  const prev=document.getElementById('prev-bons');
  const next=document.getElementById('next-bons');
  let page=1;
  function rows(target,items,empty){
    target.replaceChildren();
    if(!items.length){target.append(C.label('p',empty));return;}
    for(const item of items){
      const row=C.el('div',undefined,'history-row');
      const a=C.el('a',item.reference);
      a.href='confirmation/'+encodeURIComponent(item.token);
      a.setAttribute('aria-label',t.read+' '+item.reference);
      row.append(a);
      if(item.date) row.append(C.el('span',item.date));
      if(item.total) row.append(C.el('strong',item.total));
      if(item.cancelled) row.append(C.label('span','cancelled_title'));
      target.append(row);
    }
  }
  const device=C.read('bons',[]);
  rows(document.getElementById('device-list'),Array.isArray(device)?device.filter(b=>b&&typeof b.token==='string'):[],'device_empty');
  async function load(){
    prev.disabled=next.disabled=true;
    try{
      if(!window.TenantSDK) throw new Error();
      await TenantSDK.ready;
      if(!TenantSDK.auth.isLoggedIn()) return;
      document.getElementById('account-prompt').hidden=true;
      const res=await TenantSDK.fetch('api/mes-bons?page='+page);
      if(!res.ok) throw new Error();
      const data=await res.json();
      rows(account,data.items,'account_empty');
      prev.hidden=page<=1;
      next.hidden=!data.more;
    }catch{account.replaceChildren(C.label('p','history_error'));}finally{prev.disabled=next.disabled=false;}
  }
  prev.onclick=()=>{page=Math.max(1,page-1);load();};
  next.onclick=()=>{page++;load();};
  document.getElementById('exit-account').onclick=async()=>{try{if(window.TenantSDK){await TenantSDK.ready;await TenantSDK.auth.logout();location.reload();}}catch{account.replaceChildren(C.label('p','history_error'));}};
  load();
})();
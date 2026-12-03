(()=>{
  const t=JSON.parse(document.getElementById('ui-copy').textContent);
  const get=id=>document.getElementById(id);
  let page=1;
  async function load() {
    get('more-hours').disabled=true;
    try {
      if (!window.TenantSDK) throw new Error();
      const response=await TenantSDK.fetch('api/my-hours?p='+page,{cache:'no-store'});
      if (!response.ok) throw new Error();
      const data=await response.json();
      const list=get('hours-list');
      if (page===1) list.replaceChildren();
      if (!data.rows.length&&!list.children.length) list.textContent=t.mineEmpty;
      for (const r of data.rows) {
        const row=document.createElement('article');
        row.className='my-row';
        const labels=[['b',r.room+' · '+r.start_hour+':00–'+(r.start_hour+1)+':00'],['strong',r.reference],['span',new Intl.DateTimeFormat('en-GB',{dateStyle:'full',timeZone:'Europe/London'}).format(new Date(r.day+'T12:00:00Z'))+' · '+t.zone],['span',r.group_alias]];
        for (const [tag,text] of labels) {const node=document.createElement(tag);node.textContent=text;row.append(node);}
        list.append(row);
      }
      get('more-hours').hidden=data.current>=data.pages;
      get('account-status').textContent='';
      page++;
    } catch {get('account-status').textContent=t.myError;}
    finally {get('more-hours').disabled=false;}
  }
  get('more-hours').addEventListener('click',load);
  get('signout').addEventListener('click',async()=>{
    try {if(window.TenantSDK) {await TenantSDK.auth.logout();location.reload();}}
    catch {get('account-status').textContent=t.signOutError;}
  });
  window.addEventListener('load',async()=>{
    try {
      if (!window.TenantSDK) throw new Error();
      await TenantSDK.ready;
      if (!TenantSDK.auth.isLoggedIn()) return;
      get('account-prompt').hidden=true;
      get('account-hours').hidden=false;
      await load();
    } catch {get('account-status').textContent=t.loginUnavailable;}
  },{once:true});
})();
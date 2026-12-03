window.addEventListener('load',async()=>{
 if(!window.TenantSDK) return;
 try{
  await TenantSDK.ready;
  TenantSDK.ui.showInstallBanner();
  if(TenantSDK.config?.notifications?.enabled){
   let scheduled=false;
   const invite=()=>{
    if(scheduled) return;
    scheduled=true;
    setTimeout(()=>{try{TenantSDK.ui.showPushPrompt({title:'Les nouvelles parutions',description:'Recevez un avis quand un nouveau carnet paraît.'});}catch{}},1000);
   };
   window.addEventListener('scroll',invite,{once:true,passive:true});
   setTimeout(invite,8000);
  }else document.querySelectorAll('[data-push-btn]').forEach(b=>b.hidden=true);
 }catch{}
});
window.addEventListener('pageshow',e=>{if(e.persisted) location.reload();});
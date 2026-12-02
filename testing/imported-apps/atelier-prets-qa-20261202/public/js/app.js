window.addEventListener('load',async()=>{
 try{
  if(!window.TenantSDK) return;
  await TenantSDK.ready;
  try{TenantSDK.ui.showInstallBanner();}catch{}
  if(!TenantSDK.config||!TenantSDK.config.notifications||!TenantSDK.config.notifications.enabled) return;
  let scheduled=false;
  function schedule(){
   if(scheduled) return;
   scheduled=true;
   window.removeEventListener('scroll',schedule);
   window.removeEventListener('change',schedule);
   setTimeout(()=>{
    try{TenantSDK.ui.showPushPrompt({title:document.body.dataset.pushTitle,description:document.body.dataset.pushNote});}catch{}
   },8000);
  }
  window.addEventListener('change',schedule,{once:true});
  window.addEventListener('scroll',schedule,{once:true,passive:true});
  if(document.querySelector('#outcome')) schedule();
 }catch{}
});
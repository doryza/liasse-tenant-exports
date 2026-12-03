window.addEventListener('load',async()=>{
  if(!window.TenantSDK) return;
  try{
    await TenantSDK.ready;
    TenantSDK.ui.showInstallBanner();
    if(TenantSDK.config?.notifications?.enabled){
      let timer;
      function schedule(){if(!timer) timer=setTimeout(()=>{try{TenantSDK.ui.showPushPrompt();}catch{}},8000);}
      document.addEventListener('pointerdown',schedule,{once:true,passive:true});
      document.addEventListener('scroll',schedule,{once:true,passive:true});
      document.addEventListener('keydown',schedule,{once:true});
    }
  }catch{}
});
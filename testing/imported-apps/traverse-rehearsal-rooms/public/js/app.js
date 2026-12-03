(()=>{
  async function start() {
    if (!window.TenantSDK) return;
    try {
      await TenantSDK.ready;
      TenantSDK.ui.showInstallBanner();
      if (!TenantSDK.config?.notifications?.enabled) return;
      let scheduled=false;
      function invite() {
        if (scheduled) return;
        scheduled=true;
        setTimeout(()=>{try { if (!document.hidden&&TenantSDK.config.notifications.enabled) TenantSDK.ui.showPushPrompt(); } catch {}},1800);
        window.removeEventListener('scroll',invite);
        document.removeEventListener('click',invite);
      }
      window.addEventListener('scroll',invite,{once:true,passive:true});
      document.addEventListener('click',invite,{once:true});
    } catch {}
  }
  if (document.readyState==='complete') start();
  else window.addEventListener('load',start,{once:true});
})();
(() => {
  async function boot() {
    if (!window.TenantSDK) return;
    try {
      await TenantSDK.ready;
      try { TenantSDK.ui.showInstallBanner(); } catch {}
      if (!TenantSDK.config?.notifications?.enabled) return;
      document.querySelectorAll('[data-push-btn]').forEach(button => { button.hidden = false; });
      let scheduled = false;
      function invite() {
        if (scheduled) return;
        scheduled = true;
        for (const event of ['scroll','click','keydown']) window.removeEventListener(event,invite);
        setTimeout(() => {
          try { if (!document.hidden && TenantSDK.config.notifications.enabled) TenantSDK.ui.showPushPrompt(); } catch {}
        },8000);
      }
      for (const event of ['scroll','click','keydown']) window.addEventListener(event,invite,{passive:true});
    } catch {}
  }
  if (document.readyState==='complete') boot();
  else window.addEventListener('load',boot,{once:true});
})();
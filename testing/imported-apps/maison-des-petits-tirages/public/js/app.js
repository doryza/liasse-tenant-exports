window.addEventListener('load',async function() {
  if (!window.TenantSDK) return;
  try {
    await TenantSDK.ready;
    TenantSDK.ui.showInstallBanner();
    if (!TenantSDK.config?.notifications?.enabled) return;
    let scheduled = false;
    function invite() {
      if (scheduled) return;
      scheduled = true;
      setTimeout(function() {
        try { if (!document.hidden && !document.querySelector('dialog[open]') && TenantSDK.config.notifications.enabled) TenantSDK.ui.showPushPrompt(); } catch {}
      },1600);
    }
    window.addEventListener('scroll',invite,{once:true,passive:true});
    document.addEventListener('change',invite,{once:true});
    if (document.querySelector('.detail')) setTimeout(invite,6500);
  } catch {}
});
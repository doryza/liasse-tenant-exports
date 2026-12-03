window.addEventListener('load',async function() {
  if (!window.TenantSDK) return;
  try {
    await TenantSDK.ready;
    TenantSDK.ui.showInstallBanner();
    if (!TenantSDK.config?.notifications?.enabled) {
      document.querySelectorAll('[data-push-btn]').forEach(b=>{b.hidden=true;});
      return;
    }
    let scheduled = false;
    function offer() {
      if (scheduled) return;
      scheduled = true;
      setTimeout(function() {
        try { if (!document.querySelector('dialog[open]') && !document.hidden) TenantSDK.ui.showPushPrompt(); } catch(e) {}
      },8000);
    }
    window.addEventListener('scroll',offer,{once:true,passive:true});
    document.addEventListener('click',offer,{once:true});
  } catch(e) {}
});
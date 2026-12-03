async function openDeskPrompts() {
  if (!window.TenantSDK) return;
  try {
    await TenantSDK.ready;
    TenantSDK.ui.showInstallBanner();
    if (!TenantSDK.config || !TenantSDK.config.notifications || !TenantSDK.config.notifications.enabled) {
      document.querySelectorAll('[data-push-btn]').forEach(el=>{el.hidden=true;});
      return;
    }
    let prompted = false;
    function offer() {
      if (prompted || document.visibilityState!=='visible') return;
      prompted = true;
      try { TenantSDK.ui.showPushPrompt({title:'News from the print desk',description:'Get an occasional note when the desk has a new club print.'}); } catch {}
    }
    window.addEventListener('scroll',offer,{once:true,passive:true});
    document.addEventListener('change',offer,{once:true});
    window.setTimeout(offer,12000);
  } catch {}
}
if (document.readyState==='complete') openDeskPrompts();
else window.addEventListener('load',openDeskPrompts,{once:true});
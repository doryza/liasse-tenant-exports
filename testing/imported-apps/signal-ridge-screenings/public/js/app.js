async function platformPrompts() {
  if (!window.TenantSDK) return;
  try {
    await TenantSDK.ready;
    TenantSDK.ui.showInstallBanner();
    if (!TenantSDK.config || !TenantSDK.config.notifications || !TenantSDK.config.notifications.enabled) return;
    const prompt = document.getElementById('push-copy');
    let requested = false;
    function offer() {
      if (requested) return;
      requested = true;
      setTimeout(()=>{
        try { TenantSDK.ui.showPushPrompt({title:prompt.dataset.title,description:prompt.dataset.description}); } catch {}
      },8000);
    }
    window.addEventListener('scroll',offer,{once:true,passive:true});
    document.addEventListener('click',e=>{if (!e.target.closest('[data-push-btn]')) offer();},{once:true});
    document.addEventListener('keydown',offer,{once:true});
  } catch {}
}
if (document.readyState==='complete') platformPrompts();
else window.addEventListener('load',platformPrompts,{once:true});
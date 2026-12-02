window.addEventListener('load',async()=>{
  if (!window.TenantSDK) return;
  try {
    await TenantSDK.ready;
    TenantSDK.ui.showInstallBanner();
    const enabled = !!(TenantSDK.config && TenantSDK.config.notifications && TenantSDK.config.notifications.enabled);
    document.querySelectorAll('[data-push-btn]').forEach(el=>{el.hidden=!enabled;});
    if (!enabled) return;
    let scheduled = false;
    function offer() {
      if (scheduled) return;
      scheduled = true;
      setTimeout(()=>{try { TenantSDK.ui.showPushPrompt(); } catch (err) {}},8000);
    }
    document.addEventListener('callback-received',offer,{once:true});
    const footer = document.querySelector('.foot');
    if (footer && 'IntersectionObserver' in window) {
      const observer = new IntersectionObserver(entries=>{
        if (entries.some(entry=>entry.isIntersecting) && window.scrollY>60) {
          offer();
          observer.disconnect();
        }
      });
      observer.observe(footer);
    }
  } catch (err) {}
});
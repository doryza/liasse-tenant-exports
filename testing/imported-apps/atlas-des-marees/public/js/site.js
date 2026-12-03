(function() {
  const copy = document.getElementById('copy-link');
  if (copy) copy.addEventListener('click',async () => {
    const url = new URL(copy.dataset.share,document.baseURI).href;
    const fallback = document.querySelector('.fallback-copy');
    const status = document.getElementById('copied');
    try {
      if (!navigator.clipboard || !window.isSecureContext) throw new Error();
      await navigator.clipboard.writeText(url);
      status.hidden = false;
      fallback.hidden = true;
    } catch (e) {
      status.hidden = true;
      fallback.hidden = false;
      const input = fallback.querySelector('input');
      input.value = url;
      input.focus();
      input.select();
    }
  });
  document.addEventListener('error',e => {
    const el = e.target;
    if (el.tagName === 'IMG' && !el.dataset.replaced) {
      el.dataset.replaced = '1';
      if (el.closest('.study')) el.src = 'public/shore.svg';
      if (el.closest('.water-field')) el.src = 'public/sea.svg';
    }
  },true);
  const skip = document.querySelector('.skip');
  if (skip) skip.href = location.pathname+location.search+'#main';
  async function prompts() {
    if (!window.TenantSDK) return;
    try {
      await TenantSDK.ready;
      TenantSDK.ui.showInstallBanner();
      const enabled = !!(TenantSDK.config && TenantSDK.config.notifications && TenantSDK.config.notifications.enabled);
      const explicit = document.querySelector('[data-push-btn]');
      if (explicit && !enabled) explicit.hidden = true;
      if (!enabled) return;
      let scheduled = false;
      function afterReading() {
        if (scheduled) return;
        scheduled = true;
        window.removeEventListener('scroll',afterReading);
        document.removeEventListener('change',afterReading);
        setTimeout(async () => {
          try { if (document.visibilityState === 'visible' && !(await TenantSDK.push.isRegistered())) TenantSDK.ui.showPushPrompt(); } catch (e) {}
        },8000);
      }
      window.addEventListener('scroll',afterReading,{passive:true,once:true});
      document.addEventListener('change',afterReading,{once:true});
    } catch (e) {}
  }
  if (document.readyState === 'complete') prompts();
  else window.addEventListener('load',prompts,{once:true});
})();
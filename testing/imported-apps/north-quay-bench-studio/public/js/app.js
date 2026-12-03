(() => {
  let started = false;
  async function boot() {
    if (started || !window.TenantSDK) return;
    started = true;
    try {
      await TenantSDK.ready;
      TenantSDK.ui.showInstallBanner();
      if (!TenantSDK.config?.notifications?.enabled) return;
      let requested = false;
      const prompt = () => {
        if (requested || document.hidden || document.querySelector('dialog[open]')) return;
        requested = true;
        try { TenantSDK.ui.showPushPrompt({title:'Studio notifications',description:'Would you like to receive notices from the studio?'}); } catch {}
      };
      window.addEventListener('scroll',() => setTimeout(prompt,900),{once:true,passive:true});
      setTimeout(prompt,12000);
    } catch {}
  }
  boot();
  window.addEventListener('load',boot,{once:true});
  const copy = document.getElementById('copy-ref');
  if (copy) copy.addEventListener('click',async () => {
    const ref = document.getElementById('ref');
    const state = document.getElementById('copy-state');
    try {
      await navigator.clipboard.writeText(ref.textContent);
      state.textContent = copy.dataset.ok;
    } catch {
      const r = document.createRange();
      r.selectNodeContents(ref);
      window.getSelection().removeAllRanges();
      window.getSelection().addRange(r);
      state.textContent = copy.dataset.fallback;
    }
  });
  window.addEventListener('pageshow',e => { if (e.persisted && document.querySelector('.ledger,.receipt,#gauge')) location.replace(document.querySelector('.receipt')?new URL('.',document.baseURI).href:location.href); });
})();
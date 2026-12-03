async function ouvrirAtelier() {
  if (!window.TenantSDK) return;
  try {
    await TenantSDK.ready;
    TenantSDK.ui.showInstallBanner();
    if (!TenantSDK.config?.notifications?.enabled) return;
    const bouton = document.querySelector('[data-push-btn]');
    if (!bouton) return;
    bouton.hidden = false;
    let programme = false;
    function proposer() {
      if (programme) return;
      programme = true;
      window.removeEventListener('scroll',proposer);
      document.removeEventListener('click',proposer);
      setTimeout(()=>{
        try { if (TenantSDK.config.notifications.enabled) TenantSDK.ui.showPushPrompt({title:bouton.dataset.titre,description:bouton.dataset.description}); } catch {}
      },8000);
    }
    window.addEventListener('scroll',proposer,{passive:true,once:true});
    document.addEventListener('click',proposer,{once:true});
  } catch {}
}
if (document.readyState === 'complete') ouvrirAtelier();
else window.addEventListener('load',ouvrirAtelier,{once:true});
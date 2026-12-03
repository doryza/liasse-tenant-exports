(function() {
  async function start() {
    if (!window.TenantSDK) return;
    try {
      await TenantSDK.ready;
      try { await TenantSDK.ui.showInstallBanner(); } catch {}
      if (!TenantSDK.config?.notifications?.enabled) return;
      const footer = document.querySelector('.colophon');
      let scheduled = false;
      function afterReading() {
        if (scheduled) return;
        scheduled = true;
        document.removeEventListener('input',afterReading);
        document.removeEventListener('change',afterReading);
        document.removeEventListener('toggle',afterReading,true);
        window.removeEventListener('scroll',afterReading);
        setTimeout(async ()=>{
          try { await TenantSDK.ui.showPushPrompt({title:footer?.dataset.pushTitle,description:footer?.dataset.pushBody}); } catch {}
        },8000);
      }
      document.addEventListener('input',afterReading);
      document.addEventListener('change',afterReading);
      document.addEventListener('toggle',afterReading,true);
      window.addEventListener('scroll',afterReading,{passive:true});
    } catch {}
  }
  if (document.readyState==='complete') start(); else window.addEventListener('load',start,{once:true});
})();
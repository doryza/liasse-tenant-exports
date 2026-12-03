function activateFilters() {
  const form = document.getElementById('filters');
  if (!form) return;
  const reset = document.getElementById('reset');
  const showAll = document.getElementById('show-all');
  const status = document.getElementById('count');
  const ledger = document.getElementById('ledger');
  const failure = document.getElementById('filter-failure');
  let revision = 0;
  let controller;
  function selection() {
    const url = new URL(document.documentElement.lang,document.baseURI);
    for (const [key,value] of new FormData(form)) if (value) url.searchParams.set(key,value);
    return url;
  }
  async function update() {
    const rev = ++revision;
    if (controller) controller.abort();
    controller = new AbortController();
    const local = controller;
    const timer = setTimeout(()=>local.abort(),12000);
    const url = selection();
    reset.disabled = !url.search;
    failure.hidden = true;
    ledger.setAttribute('aria-busy','true');
    try {
      const response = await fetch(url,{signal:local.signal,credentials:'same-origin',cache:'no-store'});
      if (!response.ok) throw Error();
      const page = new DOMParser().parseFromString(await response.text(),'text/html');
      const next = page.getElementById('ledger');
      if (!next || !page.getElementById('count')) throw Error();
      if (rev!==revision) return;
      ledger.replaceChildren(...Array.from(next.childNodes));
      const nextStatus = page.getElementById('count');
      status.dataset.lk = nextStatus.dataset.lk;
      status.textContent = nextStatus.textContent;
      const action = page.getElementById('show-all');
      showAll.className = action.className;
      showAll.textContent = action.textContent;
      showAll.dataset.lk = action.dataset.lk;
      for (const link of document.querySelectorAll('[data-sync]')) {
        const other = page.querySelector('[data-sync="'+link.dataset.sync+'"]');
        if (other) link.setAttribute('href',other.getAttribute('href'));
      }
      url.hash = 'programme';
      if (location.href!==url.href) history.pushState({programme:true},'',url);
    } catch {
      if (rev===revision) failure.hidden = false;
    } finally {
      clearTimeout(timer);
      if (rev===revision) ledger.removeAttribute('aria-busy');
    }
  }
  function clear(e) {
    e.preventDefault();
    const all = form.querySelector('input[name=day][value=""]');
    all.checked = true;
    form.elements.genre.value = '';
    all.focus();
    update();
  }
  form.addEventListener('change',update);
  form.addEventListener('submit',e=>{e.preventDefault();update();});
  reset.addEventListener('click',clear);
  showAll.addEventListener('click',clear);
  document.getElementById('retry').addEventListener('click',update);
  window.addEventListener('popstate',()=>location.reload());
}
function activateShare() {
  const b = document.getElementById('share');
  if (!b) return;
  b.addEventListener('click',async function() {
    const url = new URL(b.dataset.clean,document.baseURI).href;
    const manual = document.getElementById('manual');
    const status = document.getElementById('share-status');
    manual.hidden = true;
    status.textContent = '';
    if (navigator.share) {
      try {
        await navigator.share({title:document.title,url});
        return;
      } catch (e) { if (e.name==='AbortError') return; }
    }
    try {
      await navigator.clipboard.writeText(url);
      status.textContent = b.dataset.confirm;
    } catch {
      manual.hidden = false;
      const input = manual.querySelector('input');
      input.value = url;
      input.focus();
      input.select();
    }
  });
}
async function platformReady() {
  if (!window.TenantSDK) return;
  try {
    await TenantSDK.ready;
    try { TenantSDK.ui.showInstallBanner(); } catch {}
    if (!TenantSDK.config || !TenantSDK.config.notifications || !TenantSDK.config.notifications.enabled) return;
    const copy = document.getElementById('push-copy');
    let started = false;
    const prompt = function() {
      if (started) return;
      started = true;
      window.removeEventListener('scroll',prompt);
      document.removeEventListener('change',prompt);
      setTimeout(function() {
        try { TenantSDK.ui.showPushPrompt({title:copy.dataset.title,description:copy.dataset.description}); } catch {}
      },1200);
    };
    window.addEventListener('scroll',prompt,{once:true,passive:true});
    document.addEventListener('change',prompt,{once:true});
    setTimeout(prompt,8000);
  } catch {}
}
activateFilters();
activateShare();
if (document.readyState==='complete') platformReady();
else window.addEventListener('load',platformReady,{once:true});
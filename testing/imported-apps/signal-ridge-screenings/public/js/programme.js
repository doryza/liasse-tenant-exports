let currentRequest;
document.addEventListener('click',async event=>{
  const link = event.target.closest('a[data-filter]');
  if (!link || event.defaultPrevented || event.button!==0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  const fromEmpty = Boolean(link.closest('.empty'));
  event.preventDefault();
  if (currentRequest) currentRequest.abort();
  const controller = new AbortController();
  currentRequest = controller;
  const before = document.getElementById('programme');
  before.setAttribute('aria-busy','true');
  try {
    const reply = await fetch(link.href,{signal:controller.signal,credentials:'same-origin',cache:'no-cache'});
    if (!reply.ok) throw new Error();
    const doc = new DOMParser().parseFromString(await reply.text(),'text/html');
    const next = doc.getElementById('programme');
    if (!next) throw new Error();
    before.replaceWith(next);
    doc.querySelectorAll('[data-context]').forEach(source=>{
      const target = document.querySelector('[data-context="'+source.dataset.context+'"]');
      if (target) target.setAttribute('href',source.getAttribute('href'));
    });
    history.pushState({filter:true},'',link.href);
    const cell = next.querySelector('.day-switch a[aria-current="true"]');
    if (cell) {
      cell.focus({preventScroll:true});
      if (fromEmpty && cell.dataset.value==='all') {
        const rect = cell.getBoundingClientRect();
        if (rect.top<0 || rect.bottom>window.innerHeight || rect.left<0 || rect.right>window.innerWidth) {
          cell.scrollIntoView({block:'nearest'});
        }
      }
    }
    const label = cell && (cell.getAttribute('aria-label') || cell.textContent.trim());
    document.getElementById('announcement').textContent = label ? label+' — '+next.dataset.count : next.dataset.count;
  } catch (err) {
    if (err.name!=='AbortError') location.assign(link.href);
  } finally {
    if (currentRequest===controller) currentRequest=null;
    before.removeAttribute('aria-busy');
  }
});
window.addEventListener('popstate',()=>location.reload());
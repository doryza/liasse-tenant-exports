(function() {
  const form = document.getElementById('search');
  if (!form) return;
  const q = document.getElementById('q');
  const t = JSON.parse(document.getElementById('lexique').textContent);
  let timer;
  let request;
  async function search(page) {
    clearTimeout(timer);
    if (request) request.abort();
    request = new AbortController();
    const params = new URLSearchParams();
    if (q.value.trim()) params.set('q',q.value.trim());
    if (page>1) params.set('page',String(page));
    const tail = params.size ? '?'+params.toString() : '';
    const error = document.getElementById('search-error');
    error.textContent = '';
    try {
      const res = await fetch('catalogue/planche'+tail,{signal:request.signal,cache:'no-store'});
      if (!res.ok) throw new Error();
      const html = new DOMParser().parseFromString(await res.text(),'text/html');
      const fresh = html.getElementById('planche');
      if (!fresh) throw new Error();
      document.getElementById('planche').replaceWith(fresh);
      const sup = document.getElementById('total');
      sup.textContent = fresh.dataset.total;
      sup.setAttribute('aria-label',fresh.dataset.total+' fiches actives');
      history.replaceState(null,'',new URL('.'+tail,document.baseURI));
    } catch (e) { if (e.name!=='AbortError') error.textContent = t.network; }
  }
  form.addEventListener('submit',e=>{e.preventDefault();search(1);});
  q.addEventListener('input',()=>{clearTimeout(timer);if(request)request.abort();timer=setTimeout(()=>search(1),160);});
  document.addEventListener('click',function(e) {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const clear = e.target.closest('[data-clear]');
    const page = e.target.closest('[data-page]');
    if (!clear && !page) return;
    e.preventDefault();
    if (clear) { q.value='';q.focus(); }
    search(page ? Number(new URL(page.href).searchParams.get('page') || 1) : 1);
  });
})();
(function() {
  const form = document.getElementById('filters');
  if (!form) return;
  const search = form.elements.q;
  const count = document.getElementById('match-count');
  const error = document.getElementById('filter-error');
  const positionKey = 'adm:position:'+document.baseURI;
  let timer;
  let generation = 0;
  let controller;
  function parameters() {
    const params = new URLSearchParams();
    params.set('lang',document.documentElement.lang);
    if (search.value.trim()) params.set('q',search.value.trim());
    if (form.elements.m.value) params.set('m',form.elements.m.value);
    return params;
  }
  function wireLinks(params) {
    document.querySelectorAll('[data-edition],[data-plate],[data-home],[data-to-index],[data-to-plan]').forEach(a => {
      const q = new URLSearchParams(params);
      if (a.dataset.edition) q.set('lang',a.dataset.edition);
      if (a.dataset.plate) q.set('work',String(a.dataset.plate).padStart(2,'0'));
      a.href = './?'+q.toString()+(a.hasAttribute('data-to-index') ? '#register' : a.hasAttribute('data-to-plan') ? '#shore' : '');
    });
  }
  async function update(seq) {
    const params = parameters();
    const abort = new AbortController();
    controller = abort;
    const deadline = setTimeout(() => abort.abort(),9000);
    const old = document.getElementById('register-body');
    old.setAttribute('aria-busy','true');
    try {
      const response = await fetch('api/register?'+params,{signal:abort.signal,headers:{Accept:'text/html'}});
      if (!response.ok) throw new Error();
      const html = await response.text();
      if (seq !== generation) return;
      const parsed = new DOMParser().parseFromString(html,'text/html');
      const body = parsed.getElementById('register-body');
      if (!body) throw new Error();
      old.replaceWith(body);
      count.textContent = body.dataset.countText;
      const url = new URL('./?'+params,document.baseURI);
      if (location.hash === '#register') url.hash = 'register';
      history.replaceState(null,'',url);
      wireLinks(params);
      error.hidden = true;
    } catch (e) {
      if (seq === generation) error.hidden = false;
    } finally {
      clearTimeout(deadline);
      old.removeAttribute('aria-busy');
    }
  }
  function schedule(delay) {
    const seq = ++generation;
    clearTimeout(timer);
    if (controller) controller.abort();
    wireLinks(parameters());
    timer = setTimeout(() => update(seq),delay);
  }
  search.addEventListener('input',() => schedule(130));
  form.addEventListener('change',e => { if (e.target.name === 'm') schedule(0); });
  form.addEventListener('submit',e => {
    if (error.hidden) {
      e.preventDefault();
      schedule(0);
    }
  });
  document.addEventListener('click',e => {
    const clear = e.target.closest('[data-clear]');
    if (clear) {
      e.preventDefault();
      search.value = '';
      form.querySelector('input[name=m][value=""]').checked = true;
      search.focus({preventScroll:true});
      schedule(0);
    }
    const plate = e.target.closest('a.entry[data-plate],a.landmark[data-plate]');
    if (plate) {
      try {
        if (plate.matches('a.entry[data-plate]')) sessionStorage.setItem(positionKey,JSON.stringify({y:scrollY,q:search.value.trim(),m:form.elements.m.value}));
        else sessionStorage.removeItem(positionKey);
      } catch (err) {}
    }
  });
  if (document.querySelector('[data-restore="1"]')) {
    try {
      const record = sessionStorage.getItem(positionKey);
      sessionStorage.removeItem(positionKey);
      const saved = JSON.parse(record || 'null');
      if (saved && saved.q === search.value.trim() && saved.m === form.elements.m.value && Number.isFinite(saved.y)) {
        const restore = () => requestAnimationFrame(() => window.scrollTo(0,saved.y));
        if (document.readyState === 'complete') restore();
        else window.addEventListener('load',restore,{once:true});
      }
    } catch (err) {}
  }
})();
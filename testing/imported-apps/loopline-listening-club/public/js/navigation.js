(() => {
  const button = document.querySelector('.menu-toggle');
  const nav = document.getElementById('main-nav');
  function toggle(open) {
    nav.classList.toggle('open',open);
    button.setAttribute('aria-expanded',String(open));
  }
  button.addEventListener('click',() => toggle(!nav.classList.contains('open')));
  document.addEventListener('keydown',e => {
    if (e.key === 'Escape' && nav.classList.contains('open')) {
      toggle(false);
      button.focus();
    }
  });
  document.addEventListener('click',e => {
    if (!nav.contains(e.target) && !button.contains(e.target)) toggle(false);
  });
  function fallback(img) {
    if (img?.dataset?.fallback && !img.dataset.replaced) {
      img.dataset.replaced = '1';
      img.src = img.dataset.fallback;
    }
  }
  document.addEventListener('error',e => fallback(e.target),true);
  document.querySelectorAll('img[data-fallback]').forEach(img => {
    if (img.complete && !img.naturalWidth) fallback(img);
  });
  const form = document.querySelector('.filters');
  if (!form) return;
  const result = document.getElementById('shelf-results');
  let controller;
  form.addEventListener('submit',async e => {
    const trigger = e.submitter;
    if (!trigger) return;
    e.preventDefault();
    controller?.abort();
    controller = new AbortController();
    const genre = trigger.value;
    const query = genre ? '?genre='+encodeURIComponent(genre) : '';
    result.setAttribute('aria-busy','true');
    try {
      const response = await fetch('shelf'+query,{signal:controller.signal,headers:{Accept:'text/html'}});
      if (!response.ok) throw new Error('Shelf unavailable');
      const html = await response.text();
      result.innerHTML = html;
      form.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed',String(b===trigger)));
      history.pushState({},'',new URL('.'+query+'#counter',document.baseURI));
      document.dispatchEvent(new Event('shelf-ready'));
      document.getElementById('announcer').textContent = (genre || 'All records')+': '+result.querySelectorAll('.record').length+' on this shelf.';
    } catch (err) {
      if (err.name !== 'AbortError') location.assign(new URL('.'+query+'#counter',document.baseURI));
    } finally {
      result.removeAttribute('aria-busy');
    }
  });
  window.addEventListener('popstate',() => location.reload());
})();
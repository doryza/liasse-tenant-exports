(function() {
  function useFallback(img) {
    if (!img.dataset.fallback) return;
    const fallback = img.dataset.fallback;
    delete img.dataset.fallback;
    img.src = fallback;
  }
  document.querySelectorAll('img[data-fallback]').forEach(img=>{
    img.addEventListener('error',()=>useFallback(img),{once:true});
    if (!img.getAttribute('src') || (img.complete && !img.naturalWidth)) useFallback(img);
  });
  const form = document.getElementById('lookup');
  if (!form) return;
  const search = document.getElementById('plant-search');
  const grid = document.getElementById('specimens');
  const count = document.getElementById('counter');
  const empty = document.getElementById('empty');
  const more = document.getElementById('more');
  const sheets = Array.from(grid.querySelectorAll('details'));
  let batch = Number(grid.dataset.batch)||1;
  function normalized(s) {
    return s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
  }
  function display(updateUrl) {
    const habitat = form.elements.habitat.value || 'Tous';
    const term = normalized(search.value);
    let hits = 0;
    for (const sheet of sheets) {
      const matches = (habitat==='Tous' || sheet.dataset.habitat===habitat) && sheet.dataset.search.includes(term);
      sheet.hidden = !(matches && ++hits<=batch*10);
      if (sheet.hidden) sheet.open = false;
    }
    document.getElementById('quantity').textContent = String(hits);
    const unit = document.getElementById('unit');
    unit.textContent = hits===1?count.dataset.single:count.dataset.plural;
    unit.dataset.lk = hits===1?'t:one':'t:many';
    if (empty) empty.hidden = hits!==0;
    const url = new URL(location.href);
    if (search.value.trim()) url.searchParams.set('q',search.value.trim()); else url.searchParams.delete('q');
    if (habitat!=='Tous') url.searchParams.set('habitat',habitat); else url.searchParams.delete('habitat');
    if (batch>1) url.searchParams.set('lot',String(batch)); else url.searchParams.delete('lot');
    if (updateUrl) history.replaceState(null,'',url);
    if (more) {
      more.hidden = hits<=batch*10;
      url.searchParams.set('lot',String(batch+1));
      url.hash = 'planches';
      more.href = url.href;
    }
  }
  function filter() {
    batch = 1;
    display(true);
  }
  search.addEventListener('input',filter);
  form.addEventListener('change',event=>{if (event.target.name==='habitat') filter();});
  form.addEventListener('submit',event=>{event.preventDefault();filter();});
  document.getElementById('clear-filters')?.addEventListener('submit',event=>{
    event.preventDefault();
    search.value = '';
    form.querySelector('input[value="Tous"]').checked = true;
    filter();
    search.focus();
  });
  more?.addEventListener('click',event=>{
    event.preventDefault();
    const before = new Set(sheets.filter(s=>!s.hidden));
    batch++;
    display(true);
    sheets.find(s=>!s.hidden && !before.has(s))?.querySelector('summary').focus();
  });
  document.addEventListener('keydown',event=>{
    if (event.key!=='Escape' || event.defaultPrevented || document.querySelector('[aria-modal="true"],dialog[open]')) return;
    const sheet = event.target.closest?.('details.sheet[open]:not([hidden])');
    if (!sheet) return;
    event.preventDefault();
    sheet.open = false;
    sheet.querySelector('summary').focus();
  });
  for (const sheet of sheets) {
    sheet.addEventListener('toggle',()=>{
      if (sheet.open) sheets.forEach(other=>{if (other!==sheet) other.open=false;});
    });
  }
  display(false);
})();
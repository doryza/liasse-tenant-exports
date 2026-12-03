(() => {
  const model = JSON.parse(document.getElementById('club-data').textContent);
  const t = model.t;
  const key = 'loopline-listening-club:shortlist:v1';
  const catalogue = new Map(model.records.map(a => [Number(a.id),a]));
  const el = id => document.getElementById(id);
  const list = el('ordered-records');
  let ids = [];
  function warn(message) {
    el('storage-message').textContent = message;
    el('storage-message').hidden = !message;
  }
  function read() {
    let value;
    try { value = localStorage.getItem(key); } catch { warn(t.storage_read); return; }
    try {
      const parsed = value ? JSON.parse(value) : [];
      ids = Array.isArray(parsed) ? [...new Set(parsed.filter(id => Number.isSafeInteger(id) && id>0 && (!model.available || catalogue.has(id))))] : [];
    } catch { ids = []; }
  }
  function save(next) {
    try {
      localStorage.setItem(key,JSON.stringify(next));
      ids = next;
      warn('');
      return true;
    } catch { warn(t.storage_error); return false; }
  }
  function phrase(message,fields) {
    return message.replace(/\{(title|count|position)\}/g,(match,name) => fields[name] ?? match);
  }
  function announce(message,id) {
    el('announcer').textContent = phrase(message,{title:catalogue.get(id)?.title || '',position:ids.indexOf(id)+1,count:ids.length});
  }
  function clock(seconds) {
    const mins = Math.floor(seconds/60);
    const tail = String(seconds%60).padStart(2,'0');
    return mins<60 ? mins+':'+tail : Math.floor(mins/60)+':'+String(mins%60).padStart(2,'0')+':'+tail;
  }
  function tabs() {
    document.querySelectorAll('[data-toggle]').forEach(button => {
      const id = Number(button.dataset.toggle);
      const album = catalogue.get(id);
      const position = ids.indexOf(id)+1;
      button.disabled = !album;
      button.setAttribute('aria-pressed',String(position>0));
      button.setAttribute('aria-label',phrase(position ? t.remove_from : t.add_named,{title:album?.title || ''})+(position?' · '+position:''));
      button.querySelector('[data-position]').textContent = position || '';
      button.querySelector('[data-saved-text]').hidden = !position;
      button.querySelector('[data-add-text]').hidden = !!position;
    });
    document.querySelectorAll('[data-count]').forEach(node => { node.textContent = '('+ids.length+')'; });
  }
  function closeCheck() {
    if (!list) return;
    el('clear-check').hidden = true;
    el('clear-open').hidden = false;
  }
  function paint() {
    tabs();
    if (!list) return;
    const fragment = document.createDocumentFragment();
    let seconds = 0;
    ids.forEach((id,i) => {
      const template = document.querySelector('template[data-row-template="'+id+'"]');
      if (!template) return;
      const row = template.content.firstElementChild.cloneNode(true);
      row.querySelector('.rank').textContent = i+1;
      row.querySelector('[data-change=up]').disabled = i===0;
      row.querySelector('[data-change=down]').disabled = i===ids.length-1;
      const [m,s] = catalogue.get(id).duration.split(':').map(Number);
      seconds += 60*m+s;
      fragment.append(row);
    });
    list.replaceChildren(fragment);
    list.hidden = !ids.length;
    el('list-end').hidden = !ids.length;
    el('list-empty').hidden = !!ids.length;
    el('summary-count').textContent = ids.length;
    el('summary-noun').textContent = ids.length===1 ? t.record : t.records;
    el('summary-noun').dataset.lk = ids.length===1 ? 't:record' : 't:records';
    el('summary-time').textContent = clock(seconds);
    closeCheck();
  }
  function focusRecord(id,action) {
    const row = list?.querySelector('[data-row="'+id+'"]');
    if (!row) { el('empty-browse')?.focus(); return; }
    const control = action && row.querySelector('[data-change="'+action+'"]:not(:disabled)');
    (control || row).focus();
  }
  function toggle(id) {
    read();
    if (!catalogue.has(id)) return;
    const exists = ids.includes(id);
    if (!save(exists ? ids.filter(n => n!==id) : [...ids,id])) return;
    paint();
    announce(exists?t.removed:t.added,id);
  }
  function change(id,action) {
    read();
    const index = ids.indexOf(id);
    if (index<0) { paint(); focusRecord(ids[0]); return; }
    const next = [...ids];
    if (action === 'remove') {
      next.splice(index,1);
      if (!save(next)) return;
      paint();
      focusRecord(ids[Math.min(index,ids.length-1)]);
      announce(t.removed,id);
      return;
    }
    const dest = index+(action==='up'?-1:1);
    if (dest<0 || dest>=next.length) return;
    [next[index],next[dest]] = [next[dest],next[index]];
    if (!save(next)) return;
    paint();
    focusRecord(id,action);
    announce(t.moved,id);
  }
  document.addEventListener('click',e => {
    const tab = e.target.closest('[data-toggle]');
    if (tab) return toggle(Number(tab.dataset.toggle));
    const control = e.target.closest('[data-change]');
    if (control) change(Number(control.closest('[data-row]').dataset.row),control.dataset.change);
  });
  el('clear-open')?.addEventListener('click',() => {
    el('clear-open').hidden = true;
    el('clear-check').hidden = false;
    el('clear-cancel').focus();
  });
  function cancelClear() {
    closeCheck();
    el('clear-open').focus();
  }
  el('clear-cancel')?.addEventListener('click',cancelClear);
  el('clear-check')?.addEventListener('keydown',e => { if (e.key==='Escape') cancelClear(); });
  el('clear-confirm')?.addEventListener('click',() => {
    if (!save([])) return;
    paint();
    el('empty-browse').focus();
    announce(t.cleared);
  });
  function refresh() { read(); paint(); }
  window.addEventListener('storage',e => {
    if (e.key!==key && e.key!==null) return;
    const focused = document.activeElement;
    const row = focused?.closest('[data-row]');
    refresh();
    if (row) focusRecord(ids.includes(Number(row.dataset.row))?Number(row.dataset.row):ids[0],focused.dataset.change);
    announce(t.updated);
  });
  window.addEventListener('pageshow',e => { if (e.persisted) refresh(); });
  document.addEventListener('shelf-ready',tabs);
  refresh();
})();
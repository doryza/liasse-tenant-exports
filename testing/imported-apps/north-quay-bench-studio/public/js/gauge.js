(() => {
  let board = document.getElementById('gauge');
  const dialog = document.getElementById('book-dialog');
  const form = document.getElementById('reserve-form');
  const alert = document.getElementById('desk-alert');
  if (!board || !form) return;
  let selected = null;
  let refreshing = false;
  let submitting = false;
  let words = JSON.parse(board.dataset.words);
  function cell(bench,start) { return board.querySelector('[data-bench="'+bench+'"][data-start="'+start+'"]'); }
  function announce(text,focus=false) {
    alert.textContent = text;
    alert.hidden = !text;
    if (focus) board.focus();
  }
  function choose(td) {
    board.querySelectorAll('.measured').forEach(el => {
      el.classList.remove('measured','first','second');
      el.querySelector('.measure-text').textContent = '';
    });
    const bar = document.getElementById('selection');
    if (!td || td.dataset.state!=='open') {
      selected = null;
      bar.hidden = true;
      return;
    }
    const {bench,start,interval} = td.dataset;
    selected = {bench,start,day:board.dataset.day};
    td.classList.add('measured','first');
    td.querySelector('.measure-text').textContent = interval;
    if (board.dataset.length==='60') {
      const second = cell(bench,Number(start)+30);
      if (second) {
        second.classList.add('measured','second');
        second.querySelector('.measure-text').textContent = words.included;
      }
    }
    const params = new URLSearchParams({bench,start,day:board.dataset.day,minutes:board.dataset.length});
    const date = board.dataset.dateLabel+' · Toronto time';
    document.getElementById('selection-line').textContent = bench+' · '+interval;
    document.getElementById('selection-day').textContent = date;
    document.getElementById('continue').href = 'reserve?'+params;
    document.getElementById('form-summary').textContent = bench+' · '+date+' · '+interval;
    Object.assign(form.elements.bench,{value:bench});
    form.elements.start_minute.value = start;
    form.elements.studio_day.value = board.dataset.day;
    form.elements.duration.value = board.dataset.length;
    bar.hidden = false;
  }
  const initial = board.querySelector('.first');
  if (initial) choose(initial);
  document.addEventListener('click',e => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button!==0) return;
    const link = e.target.closest('a');
    if (!link) return;
    if (link.matches('a.slot-control')) {
      e.preventDefault();
      choose(link.closest('.slot'));
      announce('');
      if (selected && e.detail === 0) document.getElementById('continue').focus();
    } else if (link.id==='continue' && selected && typeof dialog.showModal==='function') {
      e.preventDefault();
      dialog.showModal();
      form.elements.group_alias.focus();
    } else if (link.id==='change-time' && dialog.open) {
      e.preventDefault();
      dialog.close();
    }
  });
  dialog.addEventListener('close',() => {
    const action = document.getElementById('continue');
    if (selected && action) action.focus();
  });
  form.addEventListener('submit',e => {
    if (submitting) return e.preventDefault();
    if (!form.elements.group_alias.value.trim()) {
      e.preventDefault();
      form.elements.group_alias.setCustomValidity('Enter a made-up group name.');
      form.elements.group_alias.reportValidity();
      return;
    }
    submitting = true;
    form.querySelector('button[type=submit]').disabled = true;
  });
  form.elements.group_alias.addEventListener('input',() => form.elements.group_alias.setCustomValidity(''));
  async function refresh() {
    if (document.hidden || refreshing || submitting) return;
    refreshing = true;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(),9000);
    const options = {cache:'no-store',signal:controller.signal};
    try {
      const params = new URLSearchParams({day:board.dataset.day,minutes:board.dataset.length});
      const r = await fetch('api/availability?'+params,options);
      if (!r.ok) throw new Error();
      const data = await r.json();
      if (JSON.stringify([data.days[0],data.day,data.minutes,data.rows])===board.dataset.stamp) {
        if (alert.textContent===words.refresh) announce('');
        return;
      }
      params.set('day',data.day);
      const part = await fetch('gauge?'+params,options);
      if (!part.ok) throw new Error();
      const parsed = new DOMParser().parseFromString(await part.text(),'text/html').querySelector('#gauge');
      if (!parsed || submitting) return;
      const old = selected;
      const focus = document.activeElement?.closest('[data-bench]')?.dataset;
      const oldFocus = document.activeElement?.id;
      board.replaceWith(parsed);
      board = parsed;
      words = JSON.parse(board.dataset.words);
      const candidate = old && old.day===board.dataset.day ? cell(old.bench,old.start) : null;
      choose(candidate);
      if (old && !selected) {
        if (dialog.open) dialog.close();
        announce(candidate?words.collision:words.elapsed,true);
      } else if (focus) {
        const replacement = cell(focus.bench,focus.start)?.querySelector('a');
        (replacement || board).focus({preventScroll:true});
      } else if (oldFocus==='continue' && selected) document.getElementById('continue').focus({preventScroll:true});
    } catch { if (!alert.textContent || alert.hidden) announce(words.refresh); }
    finally { clearTimeout(timeout); refreshing = false; }
  }
  if (alert.dataset.focus==='yes') {
    board.setAttribute('aria-describedby','desk-alert');
    board.focus();
  }
  const active = board.querySelector('.date-tab.active');
  const strip = board.querySelector('.date-strip');
  if (active && strip.scrollWidth>strip.clientWidth) strip.scrollLeft = active.offsetLeft-strip.offsetLeft-8;
  setInterval(refresh,10000);
  window.addEventListener('focus',refresh);
  document.addEventListener('visibilitychange',refresh);
})();
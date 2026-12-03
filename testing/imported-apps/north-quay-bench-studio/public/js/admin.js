(() => {
  const $ = id => document.getElementById(id);
  const toggle = document.querySelector('.side-toggle');
  if (toggle) toggle.addEventListener('click',() => {
    const on = $('admin-links').classList.toggle('expanded');
    toggle.setAttribute('aria-expanded',String(on));
  });
  async function api(path,method='GET',body) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(),path.endsWith('generate-image')?110000:25000);
    try {
      const r = await fetch('api/admin/'+path,{method,credentials:'same-origin',cache:'no-store',signal:controller.signal,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || 'The change was not saved. Refresh and try again.');
      return data;
    } catch (e) {
      if (e.name==='AbortError') throw new Error('The request timed out. Refresh to check the saved state.');
      throw e;
    } finally { clearTimeout(timer); }
  }
  function element(name,text,cls) {
    const el = document.createElement(name);
    if (text!=null) el.textContent = text;
    if (cls) el.className = cls;
    return el;
  }
  function action(text,fn) {
    const b = element('button',text,'small-btn');
    b.type = 'button';
    b.addEventListener('click',fn);
    return b;
  }
  function imageTools(input) {
    const box = element('div',null,'image-tools');
    const file = element('input');
    file.type = 'file';
    file.accept = 'image/png,image/jpeg,image/webp';
    file.setAttribute('aria-label','Upload public studio artwork');
    const status = element('small');
    status.setAttribute('role','status');
    const prompt = element('input');
    prompt.type = 'text';
    prompt.maxLength = 1000;
    prompt.placeholder = 'Describe a studio illustration';
    prompt.setAttribute('aria-label','Artwork description');
    const gen = action('Generate artwork',async () => {
      if (!prompt.value.trim()) { status.textContent='Describe the artwork first.'; prompt.focus(); return; }
      await imageWork(() => api('generate-image','POST',{prompt:prompt.value}));
    });
    async function imageWork(fn) {
      file.disabled = gen.disabled = true;
      status.textContent = 'Preparing artwork…';
      try {
        const data = await fn();
        input.value = data.imageUrl;
        status.textContent = 'Artwork ready. Save the change to use it.';
      } catch (e) { status.textContent = e.message; }
      finally { file.disabled = gen.disabled = false; }
    }
    file.addEventListener('change',async () => {
      const f = file.files[0];
      if (!f) return;
      if (f.size>2000000) { status.textContent='Choose an image under 2 MB.'; return; }
      await imageWork(async () => {
        const encoded = await new Promise((resolve,reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.onerror = () => reject(new Error('The image could not be read. Choose it again.'));
          reader.readAsDataURL(f);
        });
        return await api('upload','POST',{data:encoded});
      });
    });
    box.append(file,prompt,gen,status);
    input.after(box);
  }
  for (const form of document.querySelectorAll('.setting-form')) {
    if (form.dataset.image==='yes') imageTools(form.elements.value);
    form.addEventListener('submit',async e => {
      e.preventDefault();
      const status = form.querySelector('.setting-actions span');
      const save = form.querySelector('.setting-actions button');
      save.disabled = true;
      try {
        await api('settings','PUT',{key:form.dataset.key,value:form.elements.value.value});
        status.textContent = 'Change saved.';
      } catch (err) { status.textContent = err.message; }
      finally { save.disabled = false; }
    });
  }
  const root = $('module');
  if (!root) return;
  const mod = JSON.parse(root.dataset.def);
  let items = JSON.parse(root.dataset.items);
  let page = 1;
  let editing = null;
  let removing = null;
  const caption = r => mod.key==='posts'?r.title:r.bench+' · '+r.group_alias;
  const time = n => (Math.floor(n/60)%12 || 12)+':'+String(n%60).padStart(2,'0')+' '+(n<720?'am':'pm');
  const when = r => r.studio_day+' · '+time(r.start_minute)+'–'+time(r.start_minute+r.duration);
  function draw() {
    const term = $('filter').value.toLowerCase().trim();
    const filtered = items.filter(r => [caption(r),r.studio_day,r.reference,r.category].filter(Boolean).join(' ').toLowerCase().includes(term));
    const sort = $('sort').value;
    filtered.sort((a,b) => sort==='name'?caption(a).localeCompare(caption(b)):sort==='old'?a.id-b.id:b.id-a.id);
    const pages = Math.max(1,Math.ceil(filtered.length/10));
    page = Math.max(1,Math.min(page,pages));
    $('entries').replaceChildren();
    for (const r of filtered.slice((page-1)*10,page*10)) {
      const tr = element('tr');
      const label = element('td',caption(r));
      if (r.reference) label.append(element('small',r.reference));
      const detail = element('td',mod.key==='posts'?(r.published?'Published':'Draft'):when(r));
      const controls = element('td');
      controls.append(action('Edit',() => edit(r)),document.createTextNode(' '),action(mod.key==='reservations'?'Cancel':'Delete',() => remove(r)));
      tr.append(label,detail,controls);
      $('entries').append(tr);
    }
    $('empty').textContent = term?'No matching entries. Clear the filter to see all entries.':'No entries. Add one to get started.';
    $('empty').hidden = filtered.length>0;
    $('page-count').textContent = 'Page '+page+' of '+pages;
    $('prev').disabled = page===1;
    $('next').disabled = page===pages;
  }
  function edit(row) {
    editing = row;
    $('edit-title').textContent = (row?'Edit ':'Add ')+(mod.key==='posts'?'desk note':'reservation');
    $('fields').replaceChildren();
    $('editor').querySelector('.feedback').textContent = '';
    for (const f of mod.fields) {
      const wrap = element('div',null,'admin-field');
      const label = element('label',f.label);
      const input = element(f.type==='select'?'select':f.type==='textarea'?'textarea':'input');
      input.name = f.name;
      input.id = 'entry-'+f.name;
      label.htmlFor = input.id;
      if (input.tagName==='INPUT') input.type = f.type==='boolean'?'checkbox':f.type==='date'?'date':f.type==='image'?'url':'text';
      if (f.type==='select') f.options.forEach((v,i) => input.add(new Option(f.optionLabels?.[i] || v,v)));
      if (f.type==='boolean') input.checked = row?Boolean(Number(row[f.name])):Boolean(f.default);
      else if (row) input.value = row[f.name] ?? '';
      else if (f.type==='date') input.value = root.dataset.today;
      if (f.maxLength) input.maxLength = f.maxLength;
      input.required = Boolean(f.required);
      input.placeholder = f.placeholder || '';
      const help = element('span',f.description,'field-help');
      help.id = input.id+'-help';
      input.setAttribute('aria-describedby',help.id);
      wrap.append(label,input,help);
      if (f.type==='image') imageTools(input);
      $('fields').append(wrap);
    }
    if (mod.key==='reservations') setupStarts(row);
    $('editor').showModal();
  }
  function setupStarts(row) {
    const field = name => $('entry-'+name);
    const day = field('studio_day'), bench = field('bench'), duration = field('duration'), start = field('start_minute');
    const clock = new Intl.DateTimeFormat('en-CA',{timeZone:'America/Toronto',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
    function update() {
      const now = Object.fromEntries(clock.formatToParts(new Date()).map(p => [p.type,p.value]));
      const today = now.year+'-'+now.month+'-'+now.day;
      const last = new Date(Date.parse(today+'T12:00:00Z')+6*86400000).toISOString().slice(0,10);
      const length = Number(duration.value);
      const occupied = items.filter(r => r.id!==row?.id && r.bench===bench.value && r.studio_day===day.value);
      for (const option of start.options) {
        const n = Number(option.value);
        const unchanged = row && row.bench===bench.value && row.studio_day===day.value && row.start_minute===n && row.duration===length;
        const past = day.value<today || (day.value===today && n<=Number(now.hour)*60+Number(now.minute)+Number(now.second)/60);
        option.disabled = !unchanged && (past || day.value>last || n+length>960 || occupied.some(r => n<r.start_minute+r.duration && r.start_minute<n+length));
      }
      const first = Array.from(start.options).find(o => !o.disabled);
      if (!start.selectedOptions[0] || start.selectedOptions[0].disabled) start.value = first?.value || '';
      $('entry-start_minute-help').textContent = first?'Available starts are shown in Toronto time. Availability is checked again when you save.':'No starts fit. Choose another date, bench or length.';
      $('edit-form').querySelector('button[type=submit]').disabled = !first;
    }
    for (const input of [day,bench,duration]) input.addEventListener('change',update);
    update();
  }
  function remove(row) {
    removing = row;
    if (mod.key==='reservations') {
      $('delete-title').textContent = 'Cancel this reservation?';
      $('confirm-delete').textContent = 'Cancel reservation';
      $('delete-dialog').querySelector('[data-close]').textContent = 'Keep reservation';
    }
    $('delete-detail').textContent = caption(row)+(mod.key==='reservations'?' · '+when(row)+'. Both the reservation and its time claims will be removed.':'. This note will be removed from the guide.');
    $('delete-dialog').querySelector('.feedback').textContent = '';
    $('delete-dialog').showModal();
  }
  async function reload() {
    const data = await api(mod.key);
    items = data[mod.key];
    draw();
  }
  $('edit-form').addEventListener('submit',async e => {
    e.preventDefault();
    const save = e.currentTarget.querySelector('button[type=submit]');
    const body = {};
    for (const f of mod.fields) {
      const input = $('entry-'+f.name);
      body[f.name] = f.type==='boolean'?input.checked:input.value;
    }
    if (editing?.revision) body.revision = editing.revision;
    save.disabled = true;
    try {
      const result = await api(mod.key+(editing?'/'+editing.id:''),editing?'PUT':'POST',body);
      const row = result[mod.singular];
      items = [row,...items.filter(r => r.id!==row.id)];
      page = 1;
      draw();
      $('editor').close();
      $('admin-status').textContent = 'Entry saved.';
    } catch (err) { $('editor').querySelector('.feedback').textContent = err.message; }
    finally { save.disabled = false; }
  });
  $('confirm-delete').addEventListener('click',async () => {
    $('confirm-delete').disabled = true;
    try {
      const revision = mod.key==='reservations'?'?revision='+encodeURIComponent(removing.revision):'';
      await api(mod.key+'/'+removing.id+revision,'DELETE');
      items = items.filter(r => r.id!==removing.id);
      draw();
      $('delete-dialog').close();
      $('admin-status').textContent = 'Entry removed.';
    } catch (e) { $('delete-dialog').querySelector('.feedback').textContent = e.message; }
    finally { $('confirm-delete').disabled = false; }
  });
  document.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click',() => b.closest('dialog').close()));
  $('add-item').addEventListener('click',() => edit(null));
  $('filter').addEventListener('input',() => { page=1; draw(); });
  $('sort').addEventListener('change',() => { page=1; draw(); });
  $('prev').addEventListener('click',() => { page--; draw(); });
  $('next').addEventListener('click',() => { page++; draw(); });
  window.addEventListener('focus',() => { if (!document.querySelector('dialog[open]')) reload().catch(() => { $('admin-status').textContent='Could not refresh. Reload the page to retry.'; }); });
  draw();
})();
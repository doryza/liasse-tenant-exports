(() => {
  const el = id => document.getElementById(id);
  const menu = document.querySelector('.admin-menu');
  menu?.addEventListener('click',() => menu.setAttribute('aria-expanded',String(el('admin-nav').classList.toggle('open'))));
  let timer;
  function notice(text) {
    el('admin-status').textContent = text;
    clearTimeout(timer);
    timer = setTimeout(() => { el('admin-status').textContent = ''; },5000);
  }
  async function request(path,method='GET',body) {
    let response;
    try {
      response = await fetch('api/admin/'+path,{method,credentials:'same-origin',headers:{'Content-Type':'application/json'},...(body ? {body:JSON.stringify(body)} : {})});
    } catch { throw new Error('Connection interrupted. Check your connection and try again.'); }
    const result = await response.json().catch(() => null);
    if (!response.ok) throw new Error(result?.error || (response.status===413 ? 'Image too large. Choose a smaller scan.' : 'Could not complete this change. Refresh and try again.'));
    if (!result || typeof result !== 'object') throw new Error('No confirmation received. Reload the page to check the change before trying again.');
    return result;
  }
  function lockWrite(container) {
    container.dataset.busy = '1';
    const controls = [...container.querySelectorAll('button,input,select,textarea')].filter(control => !control.disabled);
    controls.forEach(control => { control.disabled = true; });
    const dialog = container.closest('dialog');
    const keepOpen = event => event.preventDefault();
    dialog?.addEventListener('cancel',keepOpen);
    return () => {
      dialog?.removeEventListener('cancel',keepOpen);
      controls.forEach(control => { control.disabled = false; });
      delete container.dataset.busy;
    };
  }
  function readFile(file) {
    return new Promise((resolve,reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error('This file could not be read. Choose another image.'));
      reader.readAsDataURL(file);
    });
  }
  async function artwork(control,file) {
    const field = control.closest('.admin-field');
    const status = field.querySelector('[data-image-status]');
    const input = field.querySelector('input[type=url]');
    const form = field.closest('form');
    const submit = form.querySelector('[type=submit]');
    if (form.dataset.busy) return;
    form.dataset.busy = '1';
    const dialog = form.closest('dialog');
    const stopCancel = e => e.preventDefault();
    dialog?.addEventListener('cancel',stopCancel);
    const buttons = [...form.querySelectorAll('[data-dismiss],[data-upload],[data-generate]'),submit].filter(Boolean);
    buttons.forEach(b => { b.disabled = true; });
    try {
      let result;
      if (file) {
        if (!['image/jpeg','image/png','image/webp'].includes(file.type) || file.size>2000000) throw new Error('Choose a PNG, JPEG or WebP smaller than 2 MB.');
        status.textContent = 'Uploading scan…';
        result = await request('upload','POST',{data:await readFile(file)});
      } else {
        const prompt = field.querySelector('[data-prompt]').value.trim();
        if (!prompt) throw new Error('Describe the print before generating it.');
        status.textContent = 'Generating artwork…';
        result = await request('generate-image','POST',{prompt});
      }
      input.value = result.imageUrl;
      status.textContent = 'Artwork ready. Save this change to use it.';
    } catch (err) { status.textContent = err.message; }
    finally {
      delete form.dataset.busy;
      buttons.forEach(b => { b.disabled = false; });
      dialog?.removeEventListener('cancel',stopCancel);
    }
  }
  document.addEventListener('change',e => {
    if (e.target.matches('[data-upload]') && e.target.files[0]) artwork(e.target,e.target.files[0]);
  });
  document.addEventListener('click',e => {
    const generate = e.target.closest('[data-generate]');
    if (generate) artwork(generate);
    const close = e.target.closest('[data-dismiss]');
    if (close) el(close.dataset.dismiss).close();
  });
  document.querySelectorAll('.setting-form').forEach(form => form.addEventListener('submit',async e => {
    e.preventDefault();
    if (form.dataset.busy) return;
    const key = form.dataset.key;
    const control = form.elements.namedItem(key);
    const status = form.querySelector('.setting-status');
    const unlock = lockWrite(form);
    status.textContent = 'Saving…';
    try {
      const saved = await request('settings','PUT',{key,value:control.value});
      if (saved.key !== key || typeof saved.value !== 'string') throw new Error('Save not confirmed. Reload to check the value.');
      control.value = saved.value;
      status.textContent = 'Saved.';
    } catch (err) { status.textContent = err.message; }
    finally { unlock(); }
  }));
  const data = el('module-data');
  if (!data) return;
  const {mod,items} = JSON.parse(data.textContent);
  let all = items;
  let page = 1;
  let editing = null;
  let deleting = null;
  const size = 10;
  const rows = el('entry-rows');
  const form = el('edit-form');
  function button(label,action,id) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.dataset[action] = String(id);
    return b;
  }
  function refresh() {
    const term = el('record-search').value.toLowerCase().trim();
    const sort = el('record-sort').value;
    const found = all.filter(row => [row.title,row.artist,row.catalogue_id,row.genre,row.category,row.content,row.counter_note].some(v => String(v || '').toLowerCase().includes(term)));
    found.sort((a,b) => sort==='title' ? a.title.localeCompare(b.title) : sort==='updated' || mod.key==='posts' ? new Date(b.updated_at)-new Date(a.updated_at) || b.id-a.id : a.catalogue_id.localeCompare(b.catalogue_id,'en',{numeric:true}));
    const pages = Math.max(1,Math.ceil(found.length/size));
    page = Math.min(page,pages);
    rows.replaceChildren();
    for (const row of found.slice((page-1)*size,page*size)) {
      const tr = rows.insertRow();
      const titleCell = tr.insertCell();
      if (mod.key === 'albums' && row.published) {
        const link = document.createElement('a');
        link.href = 'album/'+encodeURIComponent(row.id);
        link.textContent = row.title;
        link.setAttribute('aria-label','View album: '+row.title);
        titleCell.append(link);
      } else titleCell.textContent = row.title;
      tr.insertCell().textContent = mod.key==='albums' ? [row.catalogue_id,row.genre,row.duration].join(' · ') : row.category;
      tr.insertCell().textContent = row.published ? 'Published' : 'Draft';
      tr.insertCell().append(button('Edit','edit',row.id),button('Delete','delete',row.id));
    }
    if (!found.length) {
      const cell = rows.insertRow().insertCell();
      cell.colSpan = 4;
      cell.textContent = term ? 'No matching entries. Clear the search to see the catalogue.' : 'No entries yet. Add the first one above.';
    }
    el('prev-page').disabled = page<=1;
    el('next-page').disabled = page>=pages;
    el('page-note').textContent = 'Page '+page+' of '+pages+' · '+found.length+' entries';
  }
  function edit(row) {
    editing = row?.id || null;
    form.reset();
    el('edit-error').textContent = '';
    form.querySelectorAll('details').forEach(node => { node.open = false; });
    form.querySelectorAll('[data-image-status]').forEach(node => { node.textContent = ''; });
    for (const field of mod.fields) {
      const control = form.elements.namedItem(field.name);
      const value = row?.[field.name] ?? field.default ?? (field.options ? field.options[0] : '');
      if (field.type==='boolean') control.checked = !!value;
      else control.value = value;
    }
    el('editor-heading').textContent = (editing?'Edit ':'Add ')+(mod.key==='albums'?'record':'note');
    el('editor').showModal();
    form.elements.namedItem(mod.fields[0].name).focus();
  }
  el('new-item').addEventListener('click',() => edit(null));
  rows.addEventListener('click',e => {
    const node = e.target.closest('button');
    if (!node) return;
    const row = all.find(x => x.id===Number(node.dataset.edit || node.dataset.delete));
    if (!row) return;
    if (node.dataset.edit) return edit(row);
    deleting = row.id;
    el('delete-name').textContent = row.title;
    el('delete-error').textContent = '';
    el('delete-dialog').showModal();
  });
  form.addEventListener('submit',async e => {
    e.preventDefault();
    if (form.dataset.busy) return;
    const payload = {};
    for (const field of mod.fields) {
      const control = form.elements.namedItem(field.name);
      payload[field.name] = field.type==='boolean' ? control.checked : control.value.trim();
    }
    const unlock = lockWrite(form);
    el('edit-error').textContent = '';
    try {
      const data = await request(mod.key+(editing?'/'+editing:''),editing?'PUT':'POST',payload);
      const saved = data[mod.singular];
      if (!saved?.id || (editing && saved.id !== editing)) throw new Error('Save not confirmed. Reload to check the entry.');
      all = [saved,...all.filter(r => r.id!==saved.id)];
      el('editor').close();
      refresh();
      notice('Saved '+saved.title+'.');
    } catch (err) { el('edit-error').textContent = err.message; }
    finally { unlock(); }
  });
  el('delete-confirm').addEventListener('click',async () => {
    const dialog = el('delete-dialog');
    if (dialog.dataset.busy) return;
    const id = deleting;
    const unlock = lockWrite(dialog);
    try {
      const result = await request(mod.key+'/'+id,'DELETE');
      if (result.deleted !== id) throw new Error('Deletion not confirmed. Reload to check the entry.');
      all = all.filter(r => r.id!==id);
      el('delete-dialog').close();
      refresh();
      notice('Entry deleted.');
      el('new-item').focus();
    } catch (err) { el('delete-error').textContent = err.message; }
    finally { unlock(); }
  });
  el('record-search').addEventListener('input',() => { page = 1; refresh(); });
  el('record-sort').addEventListener('change',() => { page = 1; refresh(); });
  el('prev-page').addEventListener('click',() => { page--; refresh(); });
  el('next-page').addEventListener('click',() => { page++; refresh(); });
  refresh();
  const wanted = Number(new URLSearchParams(location.search).get('edit'));
  const target = all.find(r => r.id===wanted);
  if (target) edit(target);
})();
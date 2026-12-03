(function() {
  const {items,mod,t,lang} = JSON.parse(document.getElementById('admin-data').textContent);
  const form = document.getElementById('item-form');
  const editor = document.getElementById('editor');
  const del = document.getElementById('delete-dialog');
  const rows = document.getElementById('rows');
  const search = document.getElementById('row-search');
  const sort = document.getElementById('sort');
  const state = document.getElementById('row-state');
  const notice = document.getElementById('notice');
  const base = 'api/admin/'+mod.key;
  const records = items.slice();
  let page = 1;
  let current = null;
  let removing = null;
  function title(r) { return r['title_'+lang] || r.title || ''; }
  function fold(s) { return String(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase(); }
  function cell(tr,value) {
    const td = document.createElement('td');
    td.textContent = value;
    tr.append(td);
    return td;
  }
  function button(label,action,id) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.dataset[action] = id;
    return b;
  }
  function render() {
    const query = fold(search.value.trim());
    const all = records.filter(r => {
      if (state.value !== '' && Number(r.published) !== Number(state.value)) return false;
      const words = [r.plate,r.title_fr,r.title_en,r.title,r.notes_fr,r.notes_en,r.category,t[r.material] || '',r.content];
      return fold(words.join(' ')).includes(query);
    });
    all.sort((a,b) => sort.value === 'name' ? title(a).localeCompare(title(b),lang) : sort.value === 'date' ? new Date(b.updated_at)-new Date(a.updated_at) : a.plate ? a.plate-b.plate : b.id-a.id);
    const pages = Math.max(1,Math.ceil(all.length/10));
    page = Math.max(1,Math.min(pages,page));
    rows.replaceChildren();
    all.slice((page-1)*10,page*10).forEach(r => {
      const tr = document.createElement('tr');
      cell(tr,(r.plate ? r.plate+' · ' : '')+title(r));
      cell(tr,mod.key === 'posts' ? t[Number(r.published) ? 'reviewed' : 'awaiting_review'] : t[Number(r.published) ? 'visible' : 'draft']);
      cell(tr,new Date(r.updated_at).toLocaleDateString(lang));
      const actions = cell(tr,'');
      actions.append(button(t.edit,'edit',r.id),button(t.remove,'delete',r.id));
      rows.append(tr);
    });
    if (!all.length) {
      const tr = document.createElement('tr');
      cell(tr,records.length ? t.no_admin_matches : t.no_rows).colSpan = 4;
      rows.append(tr);
    }
    document.getElementById('paging').textContent = t.page+' '+page+' '+t.of+' '+pages;
    document.getElementById('before').disabled = page === 1;
    document.getElementById('after').disabled = page === pages;
  }
  function open(row) {
    if (!row && mod.key === 'works' && records.length >= 6) { notice.textContent = t.all_slots; return; }
    current = row || null;
    notice.textContent = '';
    document.getElementById('form-error').textContent = '';
    document.getElementById('edit-title').textContent = row ? t.edit+' · '+title(row) : t.new_item;
    form.reset();
    mod.fields.forEach(f => {
      const el = form.elements[f.name];
      if (f.type === 'boolean') el.checked = row ? !!Number(row[f.name]) : !!f.default;
      else if (row) el.value = row[f.name] == null ? '' : row[f.name];
      else if (f.name === 'plate') el.value = [1,2,3,4,5,6].find(n => !records.some(r => Number(r.plate) === n));
      if (f.lockedOnEdit) el.readOnly = !!row;
    });
    window.atlasImagePreview();
    editor.showModal();
  }
  document.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click',() => b.closest('dialog').close()));
  document.getElementById('create-item').addEventListener('click',() => open(null));
  rows.addEventListener('click',e => {
    const b = e.target.closest('button');
    if (!b) return;
    const row = records.find(r => String(r.id) === (b.dataset.edit || b.dataset.delete));
    if (!row) return;
    if (b.hasAttribute('data-edit')) open(row);
    else {
      removing = row;
      document.getElementById('delete-name').textContent = title(row);
      document.getElementById('delete-error').textContent = '';
      del.showModal();
    }
  });
  form.addEventListener('submit',async e => {
    e.preventDefault();
    const b = form.querySelector('[type=submit]');
    if (b.disabled) return;
    b.disabled = true;
    const existing = current;
    const values = Object.fromEntries(mod.fields.map(f => [f.name,f.type === 'boolean' ? form.elements[f.name].checked : form.elements[f.name].value]));
    const error = document.getElementById('form-error');
    error.textContent = '';
    try {
      const data = await window.atlasRequest(base+(existing ? '/'+existing.id : ''),existing ? 'PUT' : 'POST',values);
      const saved = data[mod.key === 'works' ? 'work' : 'post'];
      if (existing) records.splice(records.findIndex(r => r.id === existing.id),1,saved);
      else records.unshift(saved);
      editor.close();
      notice.textContent = t.saved;
      render();
    } catch (err) { error.textContent = err.message || t.problem; }
    finally { b.disabled = false; }
  });
  document.getElementById('confirm-delete').addEventListener('click',async e => {
    const b = e.currentTarget;
    const row = removing;
    if (!row) return;
    b.disabled = true;
    try {
      await window.atlasRequest(base+'/'+row.id,'DELETE');
      records.splice(records.findIndex(r => r.id === row.id),1);
      del.close();
      notice.textContent = t.deleted;
      render();
    } catch (err) { document.getElementById('delete-error').textContent = err.message || t.problem; }
    finally { b.disabled = false; }
  });
  search.addEventListener('input',() => { page=1; render(); });
  state.addEventListener('change',() => { page=1; render(); });
  sort.addEventListener('change',() => { page=1; render(); });
  document.getElementById('before').addEventListener('click',() => { page--; render(); });
  document.getElementById('after').addEventListener('click',() => { page++; render(); });
  render();
  const first = records.find(r => String(r.id) === new URLSearchParams(location.search).get('edit'));
  if (first) open(first);
})();
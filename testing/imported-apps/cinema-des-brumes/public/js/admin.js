const sideButton = document.getElementById('side-toggle');
sideButton.addEventListener('click',function() {
  sideButton.setAttribute('aria-expanded',String(document.body.classList.toggle('side-open')));
});
document.addEventListener('keydown',function(e) {
  if (e.key==='Escape' && document.body.classList.contains('side-open')) {
    document.body.classList.remove('side-open');
    sideButton.setAttribute('aria-expanded','false');
    sideButton.focus();
  }
});
const dataNode = document.getElementById('admin-data');
if (dataNode) startAdmin(JSON.parse(dataNode.textContent));
function startAdmin(state) {
  const {mod,t,lang} = state;
  const el = id=>document.getElementById(id);
  const feedback = el('feedback');
  async function request(url,method,body,timeout=20000) {
    const controller = new AbortController();
    const timer = setTimeout(()=>controller.abort(),timeout);
    try {
      let r;
      try { r = await fetch(url,{method,credentials:'same-origin',headers:{'Content-Type':'application/json','Accept':'application/json'},body:body===undefined?undefined:JSON.stringify(body),signal:controller.signal}); }
      catch { throw Error(t.noConnection); }
      const data = await r.json().catch(()=>({error:t.serverError}));
      if (!r.ok || data.error) throw Error(data.error || t.serverError);
      return data;
    } finally { clearTimeout(timer); }
  }
  async function shrink(file) {
    if (!file || file.size>8388608 || !['image/png','image/jpeg','image/webp'].includes(file.type)) throw Error(t.badFile);
    const url = URL.createObjectURL(file);
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      const scale = Math.min(1,1440/Math.max(image.width,image.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1,Math.round(image.width*scale));
      canvas.height = Math.max(1,Math.round(image.height*scale));
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#F5F3EB';
      ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.drawImage(image,0,0,canvas.width,canvas.height);
      return canvas.toDataURL('image/jpeg',.78);
    } finally { URL.revokeObjectURL(url); }
  }
  function images(target,ratio) {
    const block = document.querySelector('.image-tools');
    if (!block) return;
    const msg = block.querySelector('.image-feedback');
    const file = block.querySelector('.image-file');
    const generate = block.querySelector('.make-image');
    const submit = block.closest('form').querySelector('[type=submit]');
    async function handle(mode) {
      if (generate.disabled) return;
      const prompt = block.querySelector('.image-prompt').value.trim();
      if (mode==='generate' && !prompt) { msg.textContent=t.noPrompt; return; }
      file.disabled = true;
      generate.disabled = true;
      submit.disabled = true;
      const owner = block.closest('dialog');
      const picker = el('setting-key');
      const token = target.dataset.session;
      if (picker) picker.disabled = true;
      msg.textContent = mode==='upload'?t.uploading:t.generating;
      try {
        const payload = mode==='upload'?{data:await shrink(file.files[0])}:{prompt,aspectRatio:ratio};
        const out = await request('api/admin/'+(mode==='upload'?'upload-image':'generate-image'),'POST',payload,mode==='upload'?45000:150000);
        if ((!owner || owner.open) && target.dataset.session===token) {
          target.value = out.imageUrl;
          msg.textContent = t.imageReady;
        }
      } catch(e) { msg.textContent = e.message || t.imageFail; }
      finally {
        generate.disabled = false;
        file.disabled = false;
        submit.disabled = false;
        if (picker) picker.disabled = false;
        file.value = '';
      }
    }
    file.addEventListener('change',()=>{if(file.files.length)handle('upload');});
    generate.addEventListener('click',()=>handle('generate'));
  }
  if (!mod) {
    const form = el('setting-form');
    const select = el('setting-key');
    const value = el('setting-value');
    const refresh = function() {
      value.value = select.selectedOptions[0].dataset.value;
      el('poster-tools').hidden = select.value!=='_p_hero_image_url';
      feedback.textContent = '';
      document.querySelector('.image-feedback').textContent = '';
    };
    select.addEventListener('change',refresh);
    refresh();
    images(value,'16:9');
    form.addEventListener('submit',async function(e) {
      e.preventDefault();
      const choice = select.selectedOptions[0];
      const b = form.querySelector('[type=submit]');
      b.disabled = true;
      select.disabled = true;
      feedback.textContent = t.saving;
      try {
        const out = await request('api/admin/settings','PUT',{key:choice.value,value:value.value});
        choice.dataset.value = out.value;
        feedback.textContent = t.saved;
      } catch(e) { feedback.textContent=e.message; }
      finally { b.disabled=false; select.disabled=false; }
    });
    return;
  }
  let items = state.items;
  let page = 1;
  let current = null;
  let pendingDelete = null;
  let session = 0;
  const table = el('records');
  const dialog = el('editor');
  const form = el('edit-form');
  const confirm = el('delete-dialog');
  const api = 'api/admin/'+mod.key;
  const name = r=>r['title_'+lang] || r.title || r.name || String(r.id);
  function button(label,key,id) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn';
    b.dataset[key] = id;
    b.textContent = label;
    return b;
  }
  function draw() {
    const term = el('find').value.trim().toLocaleLowerCase(lang);
    const sort = el('sort').value;
    const list = items.filter(r=>mod.fields.some(f=>String(f.optionLabels?.[r[f.name]] || r[f.name] || '').toLocaleLowerCase(lang).includes(term)));
    list.sort((a,b)=>sort==='latest'?new Date(b.updated_at)-new Date(a.updated_at)||a.id-b.id:(sort==='za'?-1:1)*name(a).localeCompare(name(b),lang));
    const pages = Math.max(1,Math.ceil(list.length/10));
    page = Math.min(pages,Math.max(1,page));
    table.replaceChildren();
    for (const r of list.slice((page-1)*10,page*10)) {
      const tr = table.insertRow();
      const titleCell = tr.insertCell();
      titleCell.textContent = name(r);
      if (mod.key==='screenings') {
        const venue = mod.fields.find(f=>f.name==='venue_id').optionLabels[r.venue_id];
        const details = document.createElement('small');
        details.textContent = [t[r.day],r.start_time,venue,r.published?t.visible:t.draft].filter(Boolean).join(' · ');
        titleCell.append(document.createElement('br'),details);
      }
      tr.insertCell().textContent = new Date(r.updated_at).toLocaleDateString(lang);
      const actions = tr.insertCell();
      actions.append(button(t.edit,'edit',r.id));
      if (mod.key==='screenings') actions.append(button(t.repeatScreening,'repeat',r.id));
      actions.append(button(t.remove,'delete',r.id));
    }
    if (!list.length) {
      const td = table.insertRow().insertCell();
      td.colSpan = 3;
      td.textContent = t.emptyList;
    }
    el('previous').disabled = page<=1;
    el('next').disabled = page>=pages;
    el('page-label').textContent = t.page+' '+page+' / '+pages;
  }
  function open(row,repeat=false) {
    current = repeat ? null : row;
    form.reset();
    form.elements.image_url.dataset.session = String(++session);
    for (const f of mod.fields) {
      const input = form.elements.namedItem(f.name);
      const v = row ? row[f.name] : f.default;
      if (f.type==='boolean') input.checked = !!v;
      else input.value = v ?? '';
    }
    el('editor-error').textContent = '';
    document.querySelector('.image-feedback').textContent = '';
    if (repeat) {
      form.elements.published.checked = false;
      form.elements.start_time.value = '';
    }
    el('edit-title').textContent = row ? (repeat?t.repeatScreening:t.edit)+' · '+name(row) : t.add+' · '+mod.label;
    dialog.showModal();
    (repeat?form.elements.start_time:form.querySelector('input,select,textarea')).focus();
  }
  images(form.elements.image_url,'3:2');
  el('create').addEventListener('click',()=>open(null));
  el('close').addEventListener('click',()=>dialog.close());
  el('keep').addEventListener('click',()=>confirm.close());
  table.addEventListener('click',function(e) {
    const b = e.target.closest('button');
    if (!b) return;
    const r = items.find(x=>String(x.id)===(b.dataset.edit || b.dataset.repeat || b.dataset.delete));
    if (!r) return;
    if (b.dataset.repeat) open(r,true);
    else if (b.dataset.edit) open(r);
    else {
      pendingDelete = r.id;
      el('delete-name').textContent = name(r);
      el('delete-error').textContent = '';
      confirm.showModal();
      el('keep').focus();
    }
  });
  form.addEventListener('submit',async function(e) {
    e.preventDefault();
    if (el('save').disabled) return;
    const id = current && current.id;
    const values = {};
    for (const f of mod.fields) {
      const input = form.elements.namedItem(f.name);
      values[f.name] = f.type==='boolean'?input.checked:input.value;
    }
    el('save').disabled = true;
    el('close').disabled = true;
    el('editor-error').textContent = t.saving;
    try {
      const data = await request(id?api+'/'+id:api,id?'PUT':'POST',values);
      const row = data[mod.single];
      items = items.filter(x=>x.id!==row.id).concat(row);
      if (!id) { el('find').value=''; el('sort').value='latest'; page=1; }
      dialog.close();
      draw();
      feedback.textContent = t.saved;
    } catch(e) { el('editor-error').textContent=e.message; }
    finally { el('save').disabled=false; el('close').disabled=false; }
  });
  el('delete-now').addEventListener('click',async function() {
    const b = el('delete-now');
    const id = pendingDelete;
    b.disabled = true;
    try {
      await request(api+'/'+id,'DELETE');
      items = items.filter(x=>x.id!==id);
      confirm.close();
      draw();
      feedback.textContent = t.removed;
    } catch(e) { el('delete-error').textContent=e.message; }
    finally { b.disabled=false; }
  });
  el('previous').addEventListener('click',()=>{page--;draw();});
  el('next').addEventListener('click',()=>{page++;draw();});
  el('find').addEventListener('input',()=>{page=1;draw();});
  el('sort').addEventListener('change',()=>{page=1;draw();});
  draw();
  const editId = new URLSearchParams(location.search).get('edit');
  const initial = items.find(r=>String(r.id)===editId);
  if (initial) open(initial);
}
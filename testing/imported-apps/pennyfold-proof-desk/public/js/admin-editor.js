(() => {
  const root=document.getElementById('module-editor');
  if (!root) return;
  const def=JSON.parse(root.dataset.module);
  let items=JSON.parse(root.dataset.items);
  let page=1;
  let current=null;
  let deleting=null;
  let working=false;
  const el=id=>document.getElementById(id);
  const editor=el('edit-dialog');
  const confirm=el('delete-dialog');
  const form=el('entry-form');
  const endpoint='api/admin/'+def.key;
  async function request(url,method,payload) {
    const options={method,credentials:'same-origin'};
    if (method!=='GET') {
      options.headers={'Content-Type':'application/json'};
      options.body=JSON.stringify(payload || {});
    }
    let response;
    try { response=await fetch(url,options); } catch { throw new Error('The desk is offline. Reconnect, then try again.'); }
    let data;
    try { data=await response.json(); } catch { throw new Error('Reopen administrator access, then try again.'); }
    if (!response.ok) throw new Error(data.error || 'The desk did not save that change.');
    return data;
  }
  function element(tag,text) {
    const node=document.createElement(tag);
    node.textContent=text;
    return node;
  }
  function paint() {
    const search=el('filter').value.trim().toLowerCase();
    const list=items.filter(item=>[item.title,item.caption,item.content,item.category].some(v=>String(v || '').toLowerCase().includes(search)));
    const sort=el('sort').value;
    list.sort((a,b)=>sort==='name' ? a.title.localeCompare(b.title,'en') : sort==='old' ? a.id-b.id : b.id-a.id);
    const pages=Math.max(1,Math.ceil(list.length/10));
    page=Math.min(page,pages);
    const rows=el('module-rows');
    rows.replaceChildren();
    for (const item of list.slice((page-1)*10,page*10)) {
      const row=document.createElement('tr');
      row.append(element('td',item.title),element('td',item.published ? 'Published' : 'Draft'));
      const tools=document.createElement('td');
      for (const [label,key] of [['Edit','edit'],['Delete','remove']]) {
        const button=element('button',label);
        button.type='button';
        button.dataset[key]=String(item.id);
        button.setAttribute('aria-label',label+' '+item.title);
        tools.append(button);
      }
      row.append(tools);
      rows.append(row);
    }
    if (!list.length) {
      const row=document.createElement('tr');
      const cell=element('td',search ? 'No entries match. Clear the search to see the drawer.' : 'The drawer is empty. Add its first entry above.');
      cell.colSpan=3;
      row.append(cell);
      rows.append(row);
    }
    el('page-number').textContent='Page '+page+' of '+pages;
    el('prev').disabled=page===1;
    el('next').disabled=page>=pages;
  }
  function open(item) {
    current=item;
    form.reset();
    el('edit-title').textContent=(item ? 'Edit ' : 'Add ')+def.itemLabel;
    for (const f of def.fields) {
      const input=form.elements.namedItem(f.name);
      if (f.type==='boolean') input.checked=item ? !!Number(item[f.name]) : !!f.default;
      else input.value=item && item[f.name] || '';
    }
    el('edit-error').textContent='';
    el('asset-status').textContent='';
    editor.showModal();
    form.elements.title.focus();
  }
  el('create').addEventListener('click',()=>open(null));
  el('module-rows').addEventListener('click',event=>{
    const target=event.target.closest('button');
    if (!target) return;
    const id=Number(target.dataset.edit || target.dataset.remove);
    const item=items.find(row=>row.id===id);
    if (!item) return;
    if (target.dataset.edit) return open(item);
    deleting=item;
    el('delete-label').textContent=item.title;
    el('delete-error').textContent='';
    confirm.showModal();
  });
  document.querySelectorAll('[data-close]').forEach(button=>button.addEventListener('click',()=>{if (!working) button.closest('dialog').close();}));
  [editor,confirm].forEach(dialog=>dialog.addEventListener('cancel',event=>{if (working) event.preventDefault();}));
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    if (working) return;
    working=true;
    el('save').disabled=true;
    const body={};
    for (const f of def.fields) {
      const input=form.elements.namedItem(f.name);
      body[f.name]=f.type==='boolean' ? input.checked : input.value;
    }
    try {
      const data=await request(current ? endpoint+'/'+current.id : endpoint,current ? 'PUT' : 'POST',body);
      const record=data[def.singular];
      items=[record,...items.filter(row=>row.id!==record.id)];
      el('filter').value='';
      page=1;
      paint();
      editor.close();
      el('module-status').textContent='Saved “'+record.title+'”.';
    } catch(err) { el('edit-error').textContent=err.message; }
    finally {
      working=false;
      el('save').disabled=false;
    }
  });
  el('confirm-delete').addEventListener('click',async ()=>{
    if (!deleting || working) return;
    working=true;
    el('confirm-delete').disabled=true;
    try {
      await request(endpoint+'/'+deleting.id,'DELETE');
      items=items.filter(row=>row.id!==deleting.id);
      paint();
      confirm.close();
      el('module-status').textContent='Deleted “'+deleting.title+'”.';
      deleting=null;
    } catch(err) { el('delete-error').textContent=err.message; }
    finally {
      working=false;
      el('confirm-delete').disabled=false;
    }
  });
  function readFile(file) {
    return new Promise((resolve,reject)=>{
      const reader=new FileReader();
      reader.onload=()=>resolve(reader.result);
      reader.onerror=()=>reject(new Error('The image could not be read. Choose it again.'));
      reader.readAsDataURL(file);
    });
  }
  async function asset(action) {
    if (working) return;
    working=true;
    el('save').disabled=true;
    el('generate').disabled=true;
    el('file-upload').disabled=true;
    try {
      let result;
      if (action==='upload') {
        const file=el('file-upload').files[0];
        if (!file) return;
        if (file.size>2000000) throw new Error('Choose an image smaller than 2 MB.');
        el('asset-status').textContent='Uploading illustration…';
        result=await request('api/admin/upload-image','POST',{data:await readFile(file)});
      } else {
        const prompt=el('art-prompt').value.trim();
        if (!prompt) throw new Error('Describe the print before generating it.');
        el('asset-status').textContent='Generating illustration…';
        result=await request('api/admin/generate-image','POST',{prompt});
      }
      form.elements.image_url.value=result.imageUrl;
      el('asset-status').textContent='Illustration ready. Save the entry to use it.';
    } catch(err) { el('asset-status').textContent=err.message; }
    finally {
      working=false;
      el('generate').disabled=false;
      el('file-upload').disabled=false;
      el('save').disabled=false;
    }
  }
  el('file-upload').addEventListener('change',()=>asset('upload'));
  el('generate').addEventListener('click',()=>asset('generate'));
  ['sort','filter'].forEach(id=>el(id).addEventListener(id==='sort' ? 'change' : 'input',()=>{page=1;paint();}));
  el('prev').addEventListener('click',()=>{page--;paint();});
  el('next').addEventListener('click',()=>{page++;paint();});
  paint();
})();
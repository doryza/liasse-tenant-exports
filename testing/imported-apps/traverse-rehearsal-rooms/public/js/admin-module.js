(()=>{
  const boot=JSON.parse(document.getElementById('module-data').textContent);
  let def=boot.definition;
  let rows=boot.items;
  let editing=null;
  let removing=null;
  let page=1;
  let mediaTasks=0;
  const get=id=>document.getElementById(id);
  const root='api/admin/'+def.key;
  const dialog=get('editor');
  const form=get('edit-form');
  const singular={slots:'bookable hour',posts:'studio note',rooms:'room',bookings:'reservation'}[def.key];
  function node(tag,text,cls) {
    const n=document.createElement(tag);
    if (text!==undefined) n.textContent=text;
    if (cls) n.className=cls;
    return n;
  }
  function textOf(r) {
    if (def.key==='slots') return [r.room,r.slot_day,r.start_hour+':00'].join(' · ');
    return r.name||r.title||r.group_alias||String(r.id);
  }
  function detail(r) {
    if (def.key==='slots') return r.booked?'Booked':'Open';
    if (def.key==='bookings') return [r.reference,r.room,r.day,r.start_hour+':00'].join(' · ');
    if (def.key==='rooms') return 'Column '+r.channel+' · '+r.description;
    return (r.published?'Published':'Draft')+(r.category?' · '+r.category:'');
  }
  function action(text,fn,cls='outline') {
    const b=node('button',text,cls);
    b.type='button';
    b.addEventListener('click',fn);
    return b;
  }
  function render() {
    const q=get('record-search').value.trim().toLowerCase();
    const list=rows.filter(r=>(textOf(r)+' '+detail(r)).toLowerCase().includes(q));
    const mode=get('record-sort').value;
    if (mode==='new') list.sort((a,b)=>b.id-a.id);
    if (mode==='asc'||mode==='desc') list.sort((a,b)=>textOf(a).localeCompare(textOf(b),'en',{numeric:true})*(mode==='asc'?1:-1));
    const pages=Math.max(1,Math.ceil(list.length/10));
    page=Math.min(page,pages);
    const body=get('record-rows');
    body.replaceChildren();
    for (const r of list.slice((page-1)*10,page*10)) {
      const tr=node('tr');
      const controls=node('td');
      controls.append(action('Edit',()=>edit(r)),action('Delete',()=>askDelete(r),'text-link'));
      tr.append(node('td',textOf(r)),node('td',detail(r)),controls);
      body.append(tr);
    }
    if (!list.length) {
      const td=node('td',q?'No matches. Clear the search to see all records.':'No records yet. Add the first one above.');
      td.colSpan=3;
      const tr=node('tr');
      tr.append(td);
      body.append(tr);
    }
    get('page-count').textContent='Page '+page+' of '+pages+' · '+list.length+' records';
    get('previous').disabled=page===1;
    get('next').disabled=page===pages;
  }
  async function api(url,method='GET',data) {
    const response=await fetch(url,{method,cache:'no-store',headers:{'Content-Type':'application/json'},...(data!==undefined?{body:JSON.stringify(data)}:{})});
    let result;
    try {result=await response.json();} catch {throw new Error('The desk could not read the response. Reload the list before retrying.');}
    if (!response.ok) throw new Error(result.error||'The change was not saved. Refresh and try again.');
    return result;
  }
  async function refresh(message) {
    try {
      const data=await api(root);
      const defs=await api('api/admin/modules');
      def=defs.modules.find(m=>m.key===def.key);
      rows=data[def.key];
      render();
      get('list-status').textContent=message;
    } catch {get('list-status').textContent=message+' Reload this page for the latest list.';}
  }
  function mediaField(wrap,input) {
    const file=node('input');
    file.type='file';
    file.accept='image/jpeg,image/png,image/webp';
    file.setAttribute('aria-label','Upload image');
    const prompt=node('textarea');
    prompt.placeholder='Describe a studio photo to generate';
    prompt.setAttribute('aria-label','Image description');
    const state=node('span');
    state.setAttribute('role','status');
    const tools=node('details');
    tools.append(node('summary','Upload or generate an image'),file,prompt);
    async function work(fn) {
      if (mediaTasks) return;
      mediaTasks++;
      get('save-record').disabled=true;
      file.disabled=true;
      make.disabled=true;
      state.textContent='Preparing image…';
      try {input.value=(await fn()).imageUrl;state.textContent='Image ready. Save changes to use it.';}
      catch(e) {state.textContent=e.message;}
      finally {mediaTasks--;get('save-record').disabled=false;file.disabled=false;make.disabled=false;}
    }
    file.addEventListener('change',()=>{
      const f=file.files[0];
      if (!f) return;
      if (f.size>2700000) {state.textContent='Choose an image smaller than 2.7 MB.';return;}
      work(async()=>{
        const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(new Error('Choose the image file again.'));reader.readAsDataURL(f);});
        return await api('api/admin/upload','POST',{data});
      });
    });
    const make=action('Generate with AI',()=>work(()=>api('api/admin/generate-image','POST',{prompt:prompt.value})));
    tools.append(make,state);
    wrap.append(tools);
  }
  function edit(row) {
    editing=row;
    get('edit-title').textContent=(row?'Edit ':'Add ')+singular;
    get('edit-error').textContent='';
    const host=get('edit-fields');
    host.replaceChildren();
    for (const f of def.fields) {
      const field=node('div',undefined,'admin-field');
      const label=node('label',f.label);
      label.htmlFor='f-'+f.name;
      const input=node(f.type==='select'?'select':f.type==='textarea'?'textarea':'input');
      const v=row?.[f.name]??f.default??'';
      if (f.type==='select') {
        input.append(new Option(f.placeholder,''));
        for (const value of f.options) {
          const op=new Option(f.labels?.[value]||value,value);
          op.disabled=f.occupied?.includes(value)&&String(v)!==value||false;
          input.append(op);
        }
      } else if (input.tagName==='INPUT') input.type=f.type==='boolean'?'checkbox':f.type==='image'?'url':f.type==='number'?'number':f.type==='date'?'date':'text';
      input.id='f-'+f.name;
      input.name=f.name;
      if (f.type==='boolean') input.checked=!!v;
      else input.value=v;
      input.required=!!f.required;
      input.placeholder=f.placeholder||'';
      for (const attr of ['min','max','step','maxLength']) if(f[attr]!==undefined) input[attr]=f[attr];
      const help=node('small',f.description);
      help.id='help-'+f.name;
      input.setAttribute('aria-describedby',help.id);
      field.append(label,input,help);
      if (f.type==='image') mediaField(field,input);
      host.append(field);
    }
    dialog.showModal();
  }
  function askDelete(row) {
    removing=row;
    get('delete-details').textContent=textOf(row)+'. '+(def.key==='bookings'?'Deleting this reservation releases its hour.':def.key==='rooms'?'Unbooked hours in this room will also be removed. Rooms with bookings cannot be deleted.':'This record will be removed from the site.');
    get('delete-error').textContent='';
    get('delete-dialog').showModal();
  }
  form.addEventListener('submit',async e=>{
    e.preventDefault();
    if (mediaTasks||!form.reportValidity()) return;
    const payload={};
    for (const f of def.fields) payload[f.name]=f.type==='boolean'?form.elements[f.name].checked:form.elements[f.name].value;
    if (editing?.revision) payload.revision=editing.revision;
    get('save-record').disabled=true;
    get('edit-error').textContent='';
    try {
      await api(root+(editing?'/'+editing.id:''),editing?'PUT':'POST',payload);
      dialog.close();
      await refresh('Changes saved.');
    } catch(e) {get('edit-error').textContent=e.message;}
    finally {get('save-record').disabled=false;}
  });
  get('delete-record').addEventListener('click',async()=>{
    get('delete-record').disabled=true;
    try {await api(root+'/'+removing.id,'DELETE');get('delete-dialog').close();await refresh('Record deleted.');}
    catch(e) {get('delete-error').textContent=e.message;}
    finally {get('delete-record').disabled=false;}
  });
  document.querySelectorAll('[data-close]').forEach(b=>b.addEventListener('click',()=>b.closest('dialog').close()));
  get('add-record').addEventListener('click',()=>edit(null));
  get('record-search').addEventListener('input',()=>{page=1;render();});
  get('record-sort').addEventListener('change',()=>{page=1;render();});
  get('previous').addEventListener('click',()=>{page--;render();});
  get('next').addEventListener('click',()=>{page++;render();});
  render();
})();
const {items,moduleDef,t,lang} = JSON.parse(document.getElementById('desk-state').textContent);
const el = id=>document.getElementById(id);
const endpoint = 'api/admin/'+moduleDef.key;
const form = el('record-form');
const editor = el('editor');
const confirmation = el('confirm');
const nameOf = row=>lang==='en'&&row.title_en?row.title_en:row.title;
let page = 1;
let editing = null;
let removing = null;
let busy = false;
function draw() {
  const term = el('search').value.trim().toLocaleLowerCase();
  const filtered = items.filter(r=>[r.title,r.title_en,r.category].some(v=>String(v || '').toLocaleLowerCase().includes(term)));
  filtered.sort((a,b)=>el('sort').value==='alpha'?nameOf(a).localeCompare(nameOf(b),lang):new Date(b.updated_at)-new Date(a.updated_at) || a.id-b.id);
  const count = Math.max(1,Math.ceil(filtered.length/10));
  page = Math.max(1,Math.min(count,page));
  const body = el('records');
  body.replaceChildren();
  for (const row of filtered.slice((page-1)*10,page*10)) {
    const tr = document.createElement('tr');
    const clock = row.start_time || '';
    const time = lang==='fr'?clock.replace(/^(\d+):(\d+)$/,(_,h,m)=>Number(h)+' h '+m):clock;
    const detail = moduleDef.key==='screenings'?row.start_day+' · '+time:(row.published?t.published:t.draft);
    for (const text of [nameOf(row),detail]) {
      const td = document.createElement('td');
      td.textContent=text;
      tr.append(td);
    }
    const actions = document.createElement('td');
    for (const key of ['edit','remove']) {
      const button = document.createElement('button');
      button.type='button';
      button.textContent=t[key];
      button.dataset[key]=row.id;
      actions.append(button);
    }
    tr.append(actions);
    body.append(tr);
  }
  if (!filtered.length) {
    const tr = document.createElement('tr');
    const td = document.createElement('td');
    td.colSpan=3;
    td.textContent=items.length?t.nomatch:t.noitems;
    tr.append(td);
    body.append(tr);
  }
  el('page').textContent=t.page+' '+page+' / '+count;
  el('prev').disabled=page===1;
  el('next').disabled=page===count;
}
async function request(path,method,body) {
  const r = await fetch(path,{method,credentials:'same-origin',headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
  const data = await r.json().catch(()=>({}));
  if (!r.ok) throw new Error(data.error || t.error);
  return data;
}
function preview() {
  const url = form.elements.image_url.value.trim();
  const img = el('preview');
  img.hidden=!/^https:\/\//i.test(url);
  if (!img.hidden) img.src=url;
  else img.removeAttribute('src');
}
function lock(on) {
  busy=on;
  form.querySelectorAll('button,input,select,textarea').forEach(node=>node.disabled=on);
}
let updateSchedule = ()=>{};
if (moduleDef.key==='screenings') {
  const {start_day:day,start_time:clock,duration} = form.elements;
  const hint = document.createElement('p');
  hint.setAttribute('role','status');
  duration.closest('.field').append(hint);
  const minutes = hm=>Number(hm.slice(0,2))*60+Number(hm.slice(3));
  updateSchedule = ()=>{
    hint.textContent='';
    if (!day.value || !/^(18|19|20|21|22|23):[0-5]\d$/.test(clock.value)) return;
    const length=duration.valueAsNumber;
    if (!Number.isInteger(length) || length<1) return;
    const start=minutes(clock.value);
    const end=start+length;
    if (end>1500) { hint.textContent=t.badslot; return; }
    // Use a UTC date as a civil-date counter; never convert Toronto clock input to browser time.
    const date=new Date(day.value+'T00:00:00Z');
    date.setUTCMinutes(end);
    const endDay=date.toISOString().slice(0,10);
    const h=date.getUTCHours(), m=String(date.getUTCMinutes()).padStart(2,'0');
    const time=lang==='fr'?h+' h '+m:String(h).padStart(2,'0')+':'+m;
    const conflict=items.find(r=>r.id!==editing && r.start_day===day.value && minutes(r.start_time)<end && start<minutes(r.start_time)+Number(r.duration));
    hint.textContent=t.end+' · '+endDay+' · '+time+' ('+t.toronto+')'+(conflict?' — '+t.overlap+' '+nameOf(conflict):'');
  };
  for (const input of [day,clock,duration]) input.addEventListener('input',updateSchedule);
}
function openEditor(row) {
  editing=row?row.id:null;
  form.reset();
  for (const f of moduleDef.fields) {
    const input = form.elements[f.name];
    const v = row?row[f.name]:f.default;
    if (f.type==='boolean') input.checked=Boolean(v);
    else input.value=v==null?(f.options?f.options[0]:''):v;
  }
  preview();
  updateSchedule();
  el('dialog-title').textContent=(editing?t.edit:t.add)+' · '+moduleDef.label;
  el('form-status').textContent='';
  editor.showModal();
  form.elements.title.focus();
}
el('records').addEventListener('click',e=>{
  const b=e.target.closest('button');
  if (!b) return;
  const row=items.find(r=>r.id===Number(b.dataset.edit || b.dataset.remove));
  if (!row) return;
  if (b.dataset.edit) openEditor(row);
  else {
    removing=row.id;
    el('confirm-name').textContent=nameOf(row);
    el('delete-status').textContent='';
    confirmation.showModal();
  }
});
el('new').onclick=()=>openEditor(null);
el('prev').onclick=()=>{page--;draw();};
el('next').onclick=()=>{page++;draw();};
for (const id of ['search','sort']) el(id).addEventListener('input',()=>{page=1;draw();});
form.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>editor.close());
editor.addEventListener('cancel',e=>{if(busy)e.preventDefault();});
confirmation.addEventListener('cancel',e=>{if(el('destroy').disabled)e.preventDefault();});
el('keep').onclick=()=>confirmation.close();
form.elements.image_url.addEventListener('change',preview);
form.addEventListener('submit',async event=>{
  event.preventDefault();
  if (busy) return;
  const body = Object.fromEntries(moduleDef.fields.map(f=>[f.name,f.type==='boolean'?form.elements[f.name].checked:form.elements[f.name].value]));
  lock(true);
  el('form-status').textContent=t.busy;
  try {
    const data = await request(endpoint+(editing?'/'+editing:''),editing?'PUT':'POST',body);
    const row = data[moduleDef.key==='screenings'?'screening':'post'];
    if (editing) items.splice(items.findIndex(r=>r.id===editing),1,row);
    else items.push(row);
    el('feedback').textContent=editing?t.saved:t.created;
    el('search').value='';
    el('sort').value='recent';
    page=1;
    draw();
    editor.close();
  } catch (err) { el('form-status').textContent=err.message || t.error; }
  finally { lock(false); }
});
el('destroy').onclick=async()=>{
  el('destroy').disabled=true;
  el('keep').disabled=true;
  try {
    await request(endpoint+'/'+removing,'DELETE');
    const i=items.findIndex(r=>r.id===removing);
    if (i!==-1) items.splice(i,1);
    draw();
    confirmation.close();
    el('feedback').textContent=t.deleted;
  } catch (err) { el('delete-status').textContent=err.message || t.error; }
  finally {el('destroy').disabled=false;el('keep').disabled=false;}
};
async function smallImage(file) {
  if (!file || file.size>8*1024*1024 || !['image/jpeg','image/webp','image/png'].includes(file.type)) throw new Error(t.filesize);
  const url=URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src=url;
    await img.decode();
    const canvas=document.createElement('canvas');
    for (const max of [1280,960,720,480,320]) {
      const scale=Math.min(1,max/Math.max(img.width,img.height));
      canvas.width=Math.max(1,Math.round(img.width*scale));
      canvas.height=Math.max(1,Math.round(img.height*scale));
      const ctx=canvas.getContext('2d');
      ctx.fillStyle='#F6F3E9';
      ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.drawImage(img,0,0,canvas.width,canvas.height);
      const data=canvas.toDataURL('image/jpeg',.82);
      if (data.length<94000) return data;
    }
    throw new Error(t.filesize);
  } finally {URL.revokeObjectURL(url);}
}
async function asset(work) {
  if (busy) return;
  lock(true);
  el('form-status').textContent=t.busy;
  try {
    const result=await work();
    form.elements.image_url.value=result.imageUrl;
    preview();
    el('form-status').textContent=t.assetready;
  } catch (err) {el('form-status').textContent=err.message || t.mediaerror;}
  finally {lock(false);}
}
el('upload').onchange=()=>{
  const file=el('upload').files[0];
  if (file) asset(async()=>await request('api/admin/upload','POST',{data:await smallImage(file)}));
};
el('generate').onclick=()=>{
  const prompt=window.prompt(t.prompt);
  if (prompt && prompt.trim()) asset(()=>request('api/admin/generate-image','POST',{prompt:prompt.trim()}));
};
draw();
const initial=items.find(r=>r.id===Number(new URLSearchParams(location.search).get('edit')));
if (initial) openEditor(initial);
(()=>{const {mod,items,ws,selected}=JSON.parse(document.getElementById('module-data').textContent);
const {api,el,button,imageTools}=window.AtelierAdmin;
const $=id=>document.getElementById(id);
const register=mod.key==='registrations';
const sessions=mod.key==='workshops';
const endpoint='api/admin/'+mod.key;
let data=items;
let choices=ws;
let current=1;
let active=Number(selected);
let editing=0;
let removing=0;
let requestKey='';
const fields=new Map();
function prettyDate(s,long=false){return new Intl.DateTimeFormat('fr-FR',{weekday:long?'long':'short',day:'numeric',month:long?'long':'short',...(long?{year:'numeric'}:{}),timeZone:'UTC'}).format(new Date(String(s).slice(0,10)+'T12:00:00Z'));}
function prettyHour(s){const [h,m]=s.split(':');return Number(h)+' h'+(Number(m)?' '+m:'');}
function label(r){return register?r.pseudonym:r.title;}
function filtered(){const term=$('filter').value.toLocaleLowerCase('fr').trim();
const rows=data.filter(r=>(!register||r.workshop_id===active)&&[label(r),r.category,r.reference,r.level,r.session_date].filter(Boolean).join(' ').toLocaleLowerCase('fr').includes(term));
const order=$('sort').value;
if(order!=='initial') rows.sort((a,b)=>label(a).localeCompare(label(b),'fr')*(order==='asc'?1:-1));
return rows;
}
function setBalance(){if(!register) return;
const w=choices.find(s=>s.id===active);
const n=data.filter(r=>r.workshop_id===active).length;
$('reg-title').textContent=w?w.title:'Commencez par ajouter une séance.';
$('reg-balance').textContent=w?prettyDate(w.session_date,true)+' · '+prettyHour(w.start_time)+' · '+n+(n<=1?' inscrit':' inscrits')+' sur 9 · '+(9-n)+(9-n<=1?' place libre':' places libres'):'';
$('add').disabled=!w||n>=9;
const historyLink=document.querySelector('.admin-side a[href^="admin/annulations"]');
if(historyLink) historyLink.href='admin/annulations'+(w?'?seance='+w.id:'');
}
function render(){const rows=filtered();
const max=Math.max(1,Math.ceil(rows.length/10));
current=Math.max(1,Math.min(current,max));
const body=$('rows');
body.replaceChildren();
for(const r of rows.slice((current-1)*10,current*10)){const tr=el('tr');
tr.append(el('td',label(r)),el('td',register?r.reference:sessions?prettyDate(r.session_date)+' · '+prettyHour(r.start_time):r.category||'—'));
if(!register) tr.append(el('td',sessions?r.free:r.published?'Finalisée':'Brouillon'));
const actions=el('td',undefined,'acts');
const edit=button('Modifier');
edit.dataset.edit=r.id;
const del=button(register?'Annuler l’inscription':'Supprimer');
del.dataset.remove=r.id;
actions.append(edit,document.createTextNode(' '),del);
tr.append(actions);
body.append(tr);
}
if(!rows.length){const tr=el('tr');
const td=el('td',$('filter').value?'Aucun résultat. Effacez la recherche pour retrouver la liste.':register?'Aucune inscription pour cette séance.':'Aucun élément. Ajoutez le premier avec le bouton ci-dessus.');
td.colSpan=register?3:4;
tr.append(td);
body.append(tr);
}
$('prev').disabled=current===1;
$('next').disabled=current===max;
$('page-label').textContent='Page '+current+' sur '+max;
setBalance();
}
async function refresh(){const result=await api(endpoint);
data=result[mod.key];
if(register){choices=(await api('api/admin/workshops')).workshops;
const picker=$('session-picker');
picker.replaceChildren();
for(const w of choices){const op=el('option',w.position+' · '+w.title+' — '+prettyDate(w.session_date));
op.value=w.id;
picker.append(op);
}
if(!choices.some(w=>w.id===active)) active=choices[0]?.id||0;
picker.value=String(active);
const f=mod.fields.find(f=>f.name==='workshop_id');
f.options=choices.map(w=>String(w.id));
f.optionLabels=Object.fromEntries(choices.map(w=>[w.id,w.title]));
}
render();
}
function editor(row){editing=row?.id||0;
requestKey=window.crypto?.randomUUID?.()||'';
$('edit-error').textContent='';
$('editor-title').textContent=(editing?'Modifier une ':'Ajouter une ')+mod.unit;
const host=$('fields');
host.replaceChildren();
fields.clear();
for(const f of mod.fields){const wrap=el('div',undefined,'admin-field');
const title=el('label',f.label+(f.required?' *':''));
title.htmlFor='field-'+f.name;
let input;
if(f.type==='select'){input=el('select');
for(const value of f.options){const opt=el('option',f.optionLabels?.[value]||value);
opt.value=value;
input.append(opt);
}
}else if(f.type==='textarea') input=el('textarea');
else{input=el('input');
input.type=f.type==='boolean'?'checkbox':f.type==='image'?'url':f.type==='date'?'date':'text';
}
input.id=title.htmlFor;
input.name=f.name;
input.required=!!f.required;
input.placeholder=f.placeholder||'';
if(f.maxLength) input.maxLength=f.maxLength;
if(f.type==='boolean') input.checked=!!(row?row[f.name]:f.default);
else input.value=row?(row[f.name]??''):f.name==='workshop_id'?String(active):f.type==='select'?(f.options[0]||''):'';
if(editing&&f.fixedOnEdit) input.disabled=true;
if(f.name==='start_time') input.pattern='([01][0-9]|2[0-3]):[0-5][0-9]';
const help=el('small',f.description);
help.id='help-'+f.name;
input.setAttribute('aria-describedby',help.id);
wrap.append(title,input,help);
host.append(wrap);
fields.set(f.name,input);
if(f.type==='image') imageTools(input);
}
$('save').disabled=false;
$('editor').showModal();
}
function confirmRemove(r){removing=r.id;
$('remove-error').textContent='';
$('remove-info').textContent=register?'Retirer « '+r.pseudonym+' » de l’atelier « '+r.workshop_title+' » ? Sa place redeviendra disponible.':'Supprimer « '+r.title+' » ? Cette action est définitive.';
$('remover').showModal();
$('keep').focus();
}
async function redrawAfter(message){$('notice').textContent=message;
try{await refresh();}catch{location.reload();}}
$('add').addEventListener('click',()=>editor(null));
$('rows').addEventListener('click',event=>{const b=event.target.closest('button');
if(!b) return;
const r=data.find(row=>row.id===Number(b.dataset.edit||b.dataset.remove));
if(!r) return;
if(b.dataset.edit) editor(r);
else confirmRemove(r);
});
$('edit-form').addEventListener('submit',async event=>{event.preventDefault();
const submit=$('save');
if(submit.disabled) return;
submit.disabled=true;
const body=Object.fromEntries([...fields].map(([k,input])=>[k,input.type==='checkbox'?input.checked:input.value]));
if(register&&!editing&&requestKey) body.request_key=requestKey;
try{await api(endpoint+(editing?'/'+editing:''),editing?'PUT':'POST',body);
$('editor').close();
await redrawAfter('Enregistrement effectué.');
}catch(e){$('edit-error').textContent=e.message;}
finally{submit.disabled=false;}
});
$('remove-yes').addEventListener('click',async()=>{const b=$('remove-yes');
if(b.disabled||!removing) return;
b.disabled=true;
try{await api(endpoint+'/'+removing,'DELETE');
$('remover').close();
await redrawAfter(register?'Inscription annulée. Une place est libre.':'Élément supprimé.');
}catch(e){$('remove-error').textContent=e.message;}
finally{b.disabled=false;}
});
for(const btn of document.querySelectorAll('[data-close]')) btn.addEventListener('click',()=>$(btn.dataset.close).close());
$('filter').addEventListener('input',()=>{current=1;render();});
$('sort').addEventListener('change',()=>{current=1;render();});
$('prev').addEventListener('click',()=>{current--;render();});
$('next').addEventListener('click',()=>{current++;render();});
$('session-picker')?.addEventListener('change',()=>{active=Number($('session-picker').value);
current=1;
$('filter').value='';
$('notice').textContent='';
const url=new URL(location.href);
url.searchParams.set('seance',String(active));
history.replaceState(null,'',url);
render();
});
render();
})();
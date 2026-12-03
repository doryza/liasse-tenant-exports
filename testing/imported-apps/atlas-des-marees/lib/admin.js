function fields(t) {
  const f = (name,type,label,description,placeholder,more) => Object.assign({name,type,label,description,placeholder:placeholder || ''},more || {});
  return [{key:'works',label:t.works,icon:'map-pin',fields:[
    f('plate','number',t.field_plate,t.help_plate,'1',{required:true,min:1,max:6,step:1,lockedOnEdit:true}),
    f('title_fr','text',t.field_title_fr,t.help_title_fr,'Écluse oblique',{required:true,maxLength:100}),
    f('title_en','text',t.field_title_en,t.help_title_en,'Oblique Lock',{required:true,maxLength:100}),
    f('notes_fr','textarea',t.field_notes_fr,t.help_notes_fr,t.help_note_fr,{required:true,maxLength:1600}),
    f('notes_en','textarea',t.field_notes_en,t.help_notes_en,t.help_note_en,{required:true,maxLength:1600}),
    f('material','select',t.material,t.help_material,'',{required:true,options:['steel','terracotta']}),
    f('image_url','image',t.image,t.help_image,'https://'),f('published','boolean',t.published,t.help_published,'',{default:true})
  ]},{key:'posts',label:t.posts,icon:'edit',fields:[
    f('title','text',t.title,t.help_ptitle,t.ex_title,{required:true,maxLength:200}),f('content','textarea',t.content,t.help_content,t.ex_content,{maxLength:8000}),f('category','text',t.category,t.help_category,t.ex_category,{maxLength:60}),f('image_url','image',t.image,t.help_pimage,'https://'),f('published','boolean',t.reviewed,t.help_reviewed,'',{default:false})
  ]}];
}
function fail(status,message) {
  const e = new Error(message);
  e.status = status;
  throw e;
}
function image(value,t) {
  if (!value) return '';
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' && !url.username && !url.password && value.length <= 3000) return url.href;
  } catch (e) {}
  fail(400,t.image_bad);
}
async function list(db,key) {
  return await db.all('SELECT * FROM '+key+' ORDER BY '+(key === 'works' ? 'plate' : 'updated_at DESC,id DESC'));
}
async function save(db,module,body,id,t) {
  const key = module.key;
  let current = null;
  if (id !== null) {
    current = await db.get('SELECT * FROM '+key+' WHERE id=$1',[id]);
    if (!current) fail(404,t.notfound);
  }
  const names = module.fields.map(f => f.name);
  const values = module.fields.map(f => {
    let v = body[f.name];
    if (v === undefined && current) v = current[f.name];
    if (f.type === 'boolean') return v === undefined ? Number(!!f.default) : Number([1,true,'1','true','on'].includes(v));
    if (f.type === 'number') {
      const n = Number(v);
      if (!Number.isInteger(n) || n < f.min || n > f.max) fail(400,t.invalid+' '+f.label);
      if (current && n !== Number(current[f.name])) fail(409,t.stable);
      return n;
    }
    const text = typeof v === 'string' ? v.trim() : '';
    if ((f.required && !text) || (f.maxLength && text.length > f.maxLength) || (f.options && !f.options.includes(text))) fail(400,t.invalid+' '+f.label);
    return f.type === 'image' ? image(text,t) : text;
  });
  const slots = values.map((v,i) => '$'+(i+1));
  try {
    if (id === null) return await db.get('INSERT INTO '+key+' ('+names.join(',')+') VALUES ('+slots.join(',')+') RETURNING *',values);
    const saved = await db.get('UPDATE '+key+' SET '+names.map((n,i) => n+'='+slots[i]).join(',')+',updated_at=NOW() WHERE id=$'+(values.length+1)+' RETURNING *',values.concat(id));
    if (!saved) fail(404,t.notfound);
    return saved;
  } catch (e) {
    if (e.code === '23505' || String(e.message).includes('duplicate key')) fail(409,t.plate_used);
    throw e;
  }
}
async function stats(s) {
  const visits = await s.db.get("SELECT COUNT(*)::int AS total,COUNT(*) FILTER (WHERE created_at>NOW()-INTERVAL '7 days')::int AS recent FROM site_visits");
  const counts = await s.db.get('SELECT (SELECT COUNT(*)::int FROM works) AS works,(SELECT COUNT(*)::int FROM posts) AS posts');
  const optional = async fn => { try { return await fn(); } catch (e) { return null; } };
  const [userCount,pushSubscriberCount] = await Promise.all([optional(() => s.auth.getUserCount()),optional(() => s.push.getSubscriptionCount())]);
  return Object.assign({},counts,{totalVisits:visits.total,recentVisits:visits.recent,userCount,pushSubscriberCount});
}
module.exports = {fields,fail,image,list,save,stats};
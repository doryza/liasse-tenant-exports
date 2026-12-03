const {copy,words,captions,labels,contactDefaults,translate} = require('./words');
const {validate,recordId,validImage,problem} = require('./modules');
async function settings(db) {
  const rows = await db.all('SELECT key,value FROM admin_settings');
  return Object.assign(Object.create(null),copy,Object.fromEntries(rows.map(r=>[r.key,r.value])));
}
async function initializeContact(db,config) {
  for (const [key,value] of Object.entries(contactDefaults(config || {}))) {
    if (value) await db.run('INSERT INTO admin_settings (key,value) VALUES ($1,$2) ON CONFLICT (key) DO NOTHING',[key,value]);
  }
}
function normalize(value) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
}
async function collection(db,query) {
  const term = typeof query.q==='string' ? query.q.slice(0,160) : '';
  const habitat = ['Prairie','Forêt'].includes(query.habitat) ? query.habitat : 'Tous';
  const batch = Math.max(1,Math.min(10000,parseInt(query.lot,10)||1));
  const rows = await db.all("SELECT plants.*, (strpos(lower(regexp_replace(normalize(name, NFD), '[\u0300-\u036f]', '', 'g')), $1)>0 AND ($2='Tous' OR habitat=$2)) AS matches FROM plants WHERE published=1 ORDER BY id",[normalize(term),habitat]);
  let count = 0;
  for (const row of rows) {
    row.visible = !!row.matches && ++count <= batch*10;
    row.searchKey = normalize(row.name);
  }
  const nextQuery = new URLSearchParams({q:term,habitat,lot:String(batch+1)}).toString();
  return {plants:rows,term,habitat,batch,count,nextQuery};
}
async function all(db,mod) {
  return await db.all('SELECT * FROM '+mod.key+' ORDER BY id');
}
async function write(db,mod,body,id) {
  const values = validate(mod,body);
  const cols = mod.fields.map(f=>f.name);
  const positions = cols.map((_,i)=>'$'+(i+1));
  let query = 'INSERT INTO '+mod.key+' ('+cols.join(',')+') VALUES ('+positions.join(',')+') RETURNING *';
  if (id !== undefined) {
    values.push(recordId(id));
    query = 'UPDATE '+mod.key+' SET '+cols.map((c,i)=>c+'='+positions[i]).join(',')+', updated_at=NOW() WHERE id=$'+values.length+' RETURNING *';
  }
  const row = await db.get(query,values);
  if (!row) throw problem('Cette fiche n’existe plus. Revenez à la liste.',404);
  return row;
}
async function remove(db,mod,id) {
  const row = await db.get('DELETE FROM '+mod.key+' WHERE id=$1 RETURNING id',[recordId(id)]);
  if (!row) throw problem('Cette fiche a déjà été retirée.',404);
}
function settingFields(s) {
  const t = translate(s);
  const main = Object.entries(captions).map(([key,label])=>({key,label,value:s[key] || '',image:key.startsWith('_p_')}));
  return main.concat(Object.keys(words).map(k=>{
    const inlineKey = 'text_t:'+k+'_fr';
    const key = s[inlineKey] ? inlineKey : 'text_'+k+'_fr';
    return {key,label:labels[k],value:t[k],image:false};
  }));
}
async function saveSetting(db,body) {
  const {key,value} = body || {};
  const textKey = typeof key==='string' && /^text_(?:t:)?[a-z0-9_:-]{1,64}_fr$/.test(key);
  if (!Object.hasOwn(captions,key) && !textKey && !['business_name','contact_email','contact_phone','business_address'].includes(key)) throw problem('Ce réglage ne fait pas partie de l’herbier.');
  if (typeof value!=='string' || value.length>3000) throw problem('Saisissez une valeur de moins de 3 001 caractères.');
  if (key.startsWith('_p_') && !validImage(value.trim())) throw problem('L’illustration doit avoir une adresse HTTPS valide.');
  if ((Object.hasOwn(copy,key) || textKey) && !value.trim()) throw problem('Saisissez le texte à afficher.');
  await db.run('INSERT INTO admin_settings (key,value) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value,updated_at=NOW()',[key,value.trim()]);
}
async function stats(services) {
  const visits = await services.db.get("SELECT COUNT(*)::int AS total, (COUNT(*) FILTER (WHERE created_at >= NOW()-INTERVAL '7 days'))::int AS recent FROM site_visits");
  const counts = await services.db.get('SELECT (SELECT COUNT(*)::int FROM plants) AS plants,(SELECT COUNT(*)::int FROM posts) AS posts,(SELECT COUNT(*)::int FROM plants WHERE published=1) AS visible');
  let userCount = null;
  let pushSubscriberCount = null;
  try { userCount = await services.auth.getUserCount(); } catch {}
  try { pushSubscriberCount = await services.push.getSubscriptionCount(); } catch {}
  return Object.assign({},counts,{userCount,pushSubscriberCount,totalVisits:visits.total,recentVisits:visits.recent});
}
module.exports = {settings,initializeContact,collection,all,write,remove,settingFields,saveSetting,stats};
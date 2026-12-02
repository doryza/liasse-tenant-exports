const editable = ['business_name','contact_email','contact_phone','business_address','hero_title','hero_subtitle','tagline','about_text','text_hero_en','text_intro_en','text_offer_en','text_footNote_en','_p_nav_logo_url','_p_hero_image_url'];
async function settingsOf(services) {
  const cfg = services.config || {};
  const rows = await services.db.all('SELECT key,value FROM admin_settings');
  return Object.assign({business_name:cfg.businessName || cfg.displayName || 'ValeurImmo',contact_email:cfg.contactEmail || '',contact_phone:cfg.contactPhone || '',business_address:cfg.businessAddress || ''},Object.fromEntries(rows.map(r=>[r.key,r.value])));
}
async function list(db,m) {
  return await db.all('SELECT * FROM '+m.key+' ORDER BY id DESC');
}
async function write(db,m,id,row) {
  const cols = m.fields.map(f=>f.name);
  const args = cols.map(k=>row[k]);
  const binds = cols.map((_,i)=>'$'+(i+1));
  const sql = id ? 'UPDATE '+m.key+' SET '+cols.map((k,i)=>k+'='+binds[i]).join(',')+',updated_at=NOW() WHERE id=$'+(cols.length+1)+' RETURNING *' : 'INSERT INTO '+m.key+' ('+cols.join(',')+') VALUES ('+binds.join(',')+') RETURNING *';
  return await db.get(sql,id ? [...args,id] : args);
}
async function statsOf(services) {
  const counts = await services.db.get("SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE created_at >= NOW()-INTERVAL '7 days')::int AS recent,(SELECT COUNT(*)::int FROM posts) AS posts,(SELECT COUNT(*)::int FROM callback_requests) AS callback_requests FROM site_visits");
  const [userCount,pushSubscriberCount] = await Promise.all([services.auth.getUserCount(),services.push.getSubscriptionCount()]);
  return {userCount,pushSubscriberCount,totalVisits:counts.total,recentVisits:counts.recent,posts:counts.posts,callback_requests:counts.callback_requests};
}
async function saveSetting(db,key,value,t) {
  if (!(editable.includes(key) || /^text_[a-zA-Z0-9_:-]{1,64}_(fr|en)$/.test(key)) || typeof value!=='string' || value.length>8000 || (key.endsWith('_url') && value && !/^https:\/\//i.test(value)) || (key==='contact_email' && value && !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(value))) throw Object.assign(new Error(t.invalid),{status:422});
  await db.run('INSERT INTO admin_settings (key,value) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value,updated_at=NOW()',[key,value.trim()]);
}
module.exports = {editable,settingsOf,list,write,statsOf,saveSetting};
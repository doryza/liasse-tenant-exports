const {shift,imageKey} = require('./edition');
const startSQL = "(($5::date + $6::time) AT TIME ZONE 'America/Toronto')";
const slotSQL = `tstzrange(${startSQL},${startSQL} + $7::integer * INTERVAL '1 minute','[)')`;
const imageKeySQL = "CASE WHEN id=1 THEN '_p_hero_image_url' ELSE '_p_frame_' || id || '_image_url' END";
const filmsSQL = `SELECT s.id,s.uid,s.title,s.title_en,s.note,s.note_en,COALESCE(a.value,s.image_url,'') AS image_url,s.created_at,s.updated_at,lower(s.slot) AS starts_at,to_char(lower(s.slot) AT TIME ZONE 'America/Toronto','YYYY-MM-DD') AS start_day,to_char(lower(s.slot) AT TIME ZONE 'America/Toronto','HH24:MI') AS start_time,(extract(epoch FROM upper(s.slot)-lower(s.slot))/60)::integer AS duration FROM screenings s LEFT JOIN admin_settings a ON a.key=(${imageKeySQL})`;
function fail(key,status=400) {
  const error = new Error(key);
  error.publicKey = key;
  error.status = status;
  throw error;
}
async function configSeed(db,config) {
  for (const [key,value] of Object.entries({business_name:config.businessName || config.displayName,contact_email:config.contactEmail,contact_phone:config.contactPhone,business_address:config.businessAddress})) {
    if (value) await db.run('INSERT INTO admin_settings (key,value) VALUES ($1,$2) ON CONFLICT (key) DO NOTHING',[key,value]);
  }
}
async function settings(db) {
  return Object.fromEntries((await db.all('SELECT key,value FROM admin_settings')).map(r=>[r.key,r.value]));
}
async function list(db,key) {
  return key === 'screenings' ? await db.all(filmsSQL+' ORDER BY lower(s.slot),s.id') : await db.all('SELECT * FROM posts ORDER BY updated_at DESC,id DESC');
}
async function lookup(db,key,id) {
  if (!/^\d{1,9}$/.test(String(id)) || Number(id)<1) return null;
  return key === 'screenings' ? await db.get(filmsSQL+' WHERE s.id=$1',[id]) : await db.get('SELECT * FROM posts WHERE id=$1',[id]);
}
function clean(v,max,required=false) {
  if (v == null) v = '';
  if (typeof v !== 'string') fail('invalid');
  const s = v.trim();
  if ((required && !s) || s.length>max || /\u0000/.test(s)) fail('invalid');
  return s;
}
function image(v) {
  const value = clean(v,2048);
  if (value && !/^https:\/\/[^\s<>"'\\]+$/i.test(value)) fail('badimage');
  return value;
}
async function save(services,key,id,payload,cfg) {
  const db = services.db;
  const old = id ? await lookup(db,key,id) : {};
  if (!old) fail('notfound',404);
  const b = {...old,...payload};
  const title = clean(b.title,200,true);
  const titleEn = clean(b.title_en,200,key === 'screenings');
  const url = image(b.image_url);
  if (key === 'posts') {
    const values = [title,titleEn,clean(b.content,12000),clean(b.content_en,12000),url,clean(b.category,60),[true,1,'1','true'].includes(b.published)?1:0];
    const sql = id ? 'UPDATE posts SET title=$1,title_en=$2,content=$3,content_en=$4,image_url=$5,category=$6,published=$7,updated_at=NOW() WHERE id=$8 RETURNING *' : 'INSERT INTO posts (title,title_en,content,content_en,image_url,category,published) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *';
    const record = await db.get(sql,id?values.concat(id):values);
    if (!record) fail('notfound',404);
    return record;
  }
  const day = b.start_day;
  const hm = b.start_time;
  const duration = Number(b.duration);
  if (![cfg._p_edition_friday,shift(cfg._p_edition_friday,1)].includes(day) || !/^(18|19|20|21|22|23):[0-5]\d$/.test(hm) || !Number.isInteger(duration) || duration < 1 || duration > 420) fail('badslot');
  const [h,m] = hm.split(':').map(Number);
  if (h*60+m+duration>1500) fail('badslot');
  const args = [title,titleEn,clean(b.note,2000,true),clean(b.note_en,2000,true),day,hm,duration,url];
  const statement = id ? `UPDATE screenings SET title=$1,title_en=$2,note=$3,note_en=$4,slot=${slotSQL},image_url=$8,updated_at=NOW() WHERE id=$9 RETURNING id,image_url` : `INSERT INTO screenings (title,title_en,note,note_en,slot,image_url,uid) VALUES ($1,$2,$3,$4,${slotSQL},$8,$9) RETURNING id,image_url`;
  args.push(id || services.crypto.randomUUID()+'@signalridge.invalid');
  try {
    const result = await db.get(`WITH changed AS (${statement}), synced AS (INSERT INTO admin_settings (key,value) SELECT ${imageKeySQL},image_url FROM changed ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value,updated_at=NOW()) SELECT id FROM changed`,args);
    if (!result) fail('notfound',404);
    return await lookup(db,key,result.id);
  } catch (err) {
    if (err.code==='23P01' || /exclusion constraint/i.test(err.message)) fail('overlap',409);
    throw err;
  }
}
async function remove(db,key,id) {
  if (!/^\d{1,9}$/.test(id)) fail('notfound',404);
  const sql = key === 'posts' ? 'DELETE FROM posts WHERE id=$1 RETURNING id' : `WITH gone AS (DELETE FROM screenings WHERE id=$1 RETURNING id), cleared AS (DELETE FROM admin_settings WHERE key IN (SELECT ${imageKeySQL} FROM gone)) SELECT id FROM gone`;
  if (!await db.get(sql,[id])) fail('notfound',404);
}
async function stats(s) {
  const v = await s.db.get("SELECT COUNT(*)::int AS total,COUNT(*) FILTER (WHERE created_at >= NOW()-INTERVAL '7 days')::int AS recent,(SELECT COUNT(*)::int FROM screenings) AS screenings,(SELECT COUNT(*)::int FROM posts) AS posts FROM site_visits");
  const [userCount,pushSubscriberCount] = await Promise.all([s.auth.getUserCount().catch(()=>null),s.push.getSubscriptionCount().catch(()=>null)]);
  return {userCount,pushSubscriberCount,totalVisits:v.total,recentVisits:v.recent,screenings:v.screenings,posts:v.posts};
}
module.exports = {configSeed,settings,list,lookup,save,remove,stats,clean,image,fail,imageKey};
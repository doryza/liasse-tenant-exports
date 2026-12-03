const modules=require('./modules');
const cal=require('./calendar');
function imageUrl(value) {
  const url=String(value||'').trim();
  if (url&&!/^https:\/\/[^\s<>"']{1,2000}$/i.test(url)) throw cal.fault(400,'Use an HTTPS image address or upload an image.');
  return url;
}
async function definitions(db) {
  const rooms=await db.all('SELECT id,name FROM rooms ORDER BY channel');
  const hours=await db.all(`SELECT s.id,r.name,to_char(s.slot_day,'YYYY-MM-DD') AS day,s.start_hour,(b.id IS NOT NULL) AS booked FROM slots s JOIN rooms r ON r.id=s.room_id LEFT JOIN bookings b USING(room_id,slot_day,start_hour) WHERE ${cal.windowSQL} ORDER BY s.slot_day,s.start_hour,r.channel`);
  return modules.map(m=>({...m,fields:m.fields.map(f=>{
    if (f.name==='room_id') return {...f,options:rooms.map(r=>String(r.id)),labels:Object.fromEntries(rooms.map(r=>[r.id,r.name]))};
    if (f.name==='slot_id') return {...f,options:hours.map(s=>String(s.id)),labels:Object.fromEntries(hours.map(s=>[s.id,s.day+' · '+cal.range(s.start_hour)+' · '+s.name+(s.booked?' · Booked':'')])),occupied:hours.filter(s=>s.booked).map(s=>String(s.id))};
    return f;
  })}));
}
async function list(db,m) {
  if (m.key==='bookings') return await db.all(cal.listSQL+' ORDER BY b.slot_day DESC,b.start_hour,r.channel');
  if (m.key==='slots') return await db.all("SELECT s.*,to_char(s.slot_day,'YYYY-MM-DD') AS slot_day,r.name AS room,(b.id IS NOT NULL) AS booked FROM slots s JOIN rooms r ON r.id=s.room_id LEFT JOIN bookings b USING(room_id,slot_day,start_hour) ORDER BY s.slot_day DESC,s.start_hour,r.channel");
  return await db.all('SELECT * FROM '+m.key+' ORDER BY '+(m.key==='rooms'?'channel':'id DESC'));
}
function values(m,body,old={}) {
  return m.fields.map(f=>{
    const v=body[f.name]??old[f.name]??f.default??'';
    if (f.required&&!String(v).trim()) throw cal.fault(400,'Enter '+f.label.toLowerCase()+'.');
    if (f.type==='number'||f.type==='select') return cal.integer(v,f.min??1,f.max??2147483647);
    if (f.type==='image') return imageUrl(v);
    if (f.type==='boolean') return [true,1,'1','true','on'].includes(v)?1:0;
    if (f.type==='date'&&!/^\d{4}-\d{2}-\d{2}$/.test(String(v))) throw cal.fault(400,'Choose a valid London date.');
    const text=String(v).trim();
    if (text.length>(f.maxLength||5000)) throw cal.fault(400,'Shorten '+f.label.toLowerCase()+' and try again.');
    return text;
  });
}
async function write(services,m,body,id) {
  const db=services.db;
  if (m.key==='bookings') {
    const data={...body,image_url:imageUrl(body.image_url)};
    if (id) return await cal.change(services,id,data);
    return await cal.create(services,{...data,request_key:services.crypto.randomUUID()});
  }
  const old=id?await db.get('SELECT *'+(m.key==='slots'?",to_char(slot_day,'YYYY-MM-DD') AS slot_day":'')+' FROM '+m.key+' WHERE id=$1',[id]):{};
  if (!old) throw cal.fault(404,'This record no longer exists. Reload the list.');
  const v=values(m,body,old);
  const cols=m.fields.map(f=>f.name);
  if (m.key==='slots') {
    const day=v[cols.indexOf('slot_day')];
    const open=await db.get(`SELECT $1::date BETWEEN ${cal.today}+1 AND ${cal.today}+7 AS valid`,[day]);
    if (!open.valid) throw cal.fault(400,'Choose a date within the seven-day booking board.');
  }
  if (id) return await db.get('UPDATE '+m.key+' SET '+cols.map((c,i)=>c+'=$'+(i+1)).join(',')+',updated_at=NOW() WHERE id=$'+(v.length+1)+' RETURNING *',[...v,id]);
  const insert='INSERT INTO '+m.key+'('+cols.join(',')+') VALUES('+v.map((_,i)=>'$'+(i+1)).join(',')+') RETURNING *';
  if (m.key==='rooms') return await db.get(`WITH made AS (${insert}), added AS (INSERT INTO slots(room_id,slot_day,start_hour) SELECT made.id,${cal.today}+d,h FROM made,generate_series(1,7) d,generate_series(12,19) h RETURNING id) SELECT * FROM made`,v);
  return await db.get(insert,v);
}
async function remove(db,m,id) {
  const gone=await db.get('DELETE FROM '+m.key+' WHERE id=$1 RETURNING id',[id]);
  if (!gone) throw cal.fault(404,'This record was already removed. Reload the list.');
}
async function stats(services) {
  const db=services.db;
  const visits=await db.get("SELECT count(*)::int AS total,count(*) FILTER(WHERE created_at>=NOW()-INTERVAL '7 days')::int AS recent FROM site_visits");
  const counts={};
  for (const m of modules) counts[m.key]=(await db.get('SELECT count(*)::int AS n FROM '+m.key)).n;
  return {userCount:await services.auth.getUserCount(),pushSubscriberCount:await services.push.getSubscriptionCount(),totalVisits:visits.total,recentVisits:visits.recent,counts};
}
async function settings(db) {
  return Object.fromEntries((await db.all('SELECT key,value FROM admin_settings')).map(x=>[x.key,x.value]));
}
async function saveSetting(db,key,value) {
  if (typeof key!=='string'||!/^[a-zA-Z0-9_:-]{1,100}$/.test(key)||['_p_hours_through','_p_callboard_seeded','_p_business_seeded'].includes(key)) throw cal.fault(400,'Choose an editable setting.');
  if (typeof value!=='string'||value.length>12000) throw cal.fault(400,'Enter a setting of 12,000 characters or fewer.');
  if (key.endsWith('_image_url')||key==='_p_nav_logo_url') imageUrl(value);
  await db.run('INSERT INTO admin_settings(key,value) VALUES($1,$2) ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value,updated_at=NOW()',[key,value]);
}
module.exports={definitions,list,write,remove,stats,settings,saveSetting};
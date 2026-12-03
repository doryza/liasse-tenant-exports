const today = "(NOW() AT TIME ZONE 'Europe/London')::date";
const windowSQL = `s.slot_day BETWEEN ${today}+1 AND ${today}+7`;
const futureSQL = "(b.slot_day + make_time(b.start_hour,0,0)) AT TIME ZONE 'Europe/London' > NOW()";
const joins = ' FROM bookings b JOIN slots s USING(room_id,slot_day,start_hour) JOIN rooms r ON r.id=b.room_id';
const bookingCols = "b.id,b.group_alias,b.reference,b.revision,b.image_url,b.created_at,b.updated_at,b.room_id,b.start_hour,s.id AS slot_id,r.name AS room,to_char(b.slot_day,'YYYY-MM-DD') AS day";
const listSQL = 'SELECT '+bookingCols+joins;
function fault(status,message,extra={}) {
  return Object.assign(new Error(message),{status,extra});
}
function integer(value,min=1,max=2147483647) {
  const n=Number(value);
  if (!Number.isInteger(n)||n<min||n>max) throw fault(400,'Choose a valid value and try again.');
  return n;
}
function aliasOf(value) {
  if (typeof value!=='string'||!value.trim()||Array.from(value.trim()).length>48||/[\u0000-\u001f\u007f]/.test(value)) throw fault(400,'Enter a group alias of 1 to 48 characters on one line.');
  return value.trim();
}
function hour(h) { return Number(h)+':00'; }
function range(h) { return hour(h)+'–'+hour(Number(h)+1); }
function dateLabel(day,options={weekday:'long',day:'numeric',month:'long',year:'numeric'}) {
  return new Intl.DateTimeFormat('en-GB',{...options,timeZone:'Europe/London'}).format(new Date(day+'T12:00:00Z'));
}
async function ensureWeek(db) {
  await db.run(`WITH prior AS (SELECT COALESCE((SELECT value::date FROM admin_settings WHERE key='_p_hours_through'),${today}) AS last_day), advance AS (INSERT INTO admin_settings(key,value) VALUES('_p_hours_through',to_char(${today}+7,'YYYY-MM-DD')) ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value,updated_at=NOW() WHERE admin_settings.value::date < EXCLUDED.value::date RETURNING key) INSERT INTO slots(room_id,slot_day,start_hour) SELECT r.id,${today}+d,h FROM advance,prior,rooms r,generate_series(1,7) d,generate_series(12,19) h WHERE ${today}+d>prior.last_day ON CONFLICT(room_id,slot_day,start_hour) DO NOTHING`);
}
async function board(db,requested) {
  await ensureWeek(db);
  const days=await db.all(`SELECT to_char(${today}+d,'YYYY-MM-DD') AS day FROM generate_series(1,7) d ORDER BY d`);
  const day=days.some(x=>x.day===requested)?requested:days[0].day;
  const rooms=await db.all('SELECT id,channel,name FROM rooms ORDER BY channel');
  const slots=await db.all('SELECT s.id,s.room_id,s.start_hour,(b.id IS NOT NULL) AS booked FROM slots s LEFT JOIN bookings b USING(room_id,slot_day,start_hour) WHERE s.slot_day=$1::date',[day]);
  const cells={};
  for (const slot of slots) cells[slot.start_hour+':'+slot.room_id]=slot;
  return {days,day,rooms,cells,openCount:slots.filter(s=>!s.booked).length};
}
async function destination(db,id) {
  const slot=await db.get(`SELECT s.id,s.room_id,s.start_hour,to_char(s.slot_day,'YYYY-MM-DD') AS day,r.name AS room FROM slots s JOIN rooms r ON r.id=s.room_id WHERE s.id=$1 AND ${windowSQL}`,[integer(id)]);
  if (!slot) throw fault(409,'That hour is no longer on the board. Choose another open hour.',{code:'unavailable'});
  return slot;
}
async function alternative(db,slot) {
  return await db.get(`SELECT s.id,s.start_hour,s.room_id,r.name AS room,to_char(s.slot_day,'YYYY-MM-DD') AS day FROM slots s JOIN rooms r ON r.id=s.room_id LEFT JOIN bookings b USING(room_id,slot_day,start_hour) WHERE b.id IS NULL AND ${windowSQL} ORDER BY CASE WHEN s.slot_day=$1::date AND s.start_hour=$2 THEN 0 WHEN (s.slot_day,s.start_hour)>($1::date,$2::integer) THEN 1 ELSE 2 END,abs((s.slot_day-$1::date)*24+s.start_hour-$2),r.channel LIMIT 1`,[slot.day,slot.start_hour]);
}
async function byId(db,id) { return await db.get(listSQL+' WHERE b.id=$1',[integer(id)]); }
function reference(services) {
  const alphabet='23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  return 'TR-'+Array.from({length:6},()=>alphabet[services.crypto.randomInt(0,alphabet.length)]).join('');
}
async function create(services,input,userId=null) {
  const db=services.db;
  const alias=aliasOf(input.group_alias);
  const key=String(input.request_key||'');
  if (!/^[a-f0-9-]{36}$/i.test(key)) throw fault(400,'Refresh the booking station and choose your hour again.');
  const slotId=integer(input.slot_id);
  const owner=userId==null?null:String(userId);
  const replay=async()=>await db.get(listSQL+' WHERE b.request_key=$1 AND b.user_id IS NOT DISTINCT FROM $2::text',[key,owner]);
  const prior=await replay();
  if (prior) return prior;
  const slot=await destination(db,slotId);
  for (let attempt=0;attempt<4;attempt++) {
    const inserted=await db.get(`INSERT INTO bookings(room_id,slot_day,start_hour,group_alias,reference,request_key,user_id,image_url) SELECT s.room_id,s.slot_day,s.start_hour,$2,$3,$4,$5,$6 FROM slots s WHERE s.id=$1 AND s.slot_day=$7::date AND s.start_hour=$8 AND s.room_id=$9 AND ${windowSQL} ON CONFLICT DO NOTHING RETURNING id`,[slotId,alias,reference(services),key,owner,input.image_url||'',slot.day,slot.start_hour,slot.room_id]);
    if (inserted) return await byId(db,inserted.id);
    const repeated=await replay();
    if (repeated) return repeated;
    const taken=await db.get('SELECT id FROM bookings WHERE room_id=$1 AND slot_day=$2::date AND start_hour=$3',[slot.room_id,slot.day,slot.start_hour]);
    if (taken) throw fault(409,'That hour was just booked.',{code:'taken',alternative:await alternative(db,slot)});
    await destination(db,slotId);
  }
  throw fault(409,'The board changed. Refresh it and select an open hour.',{code:'unavailable'});
}
async function change(services,id,input,moveOnly=false) {
  const db=services.db;
  const old=await byId(db,id);
  if (!old) throw fault(404,'This booking is no longer in the register.');
  const revision=integer(input.revision??(moveOnly?0:old.revision));
  if (revision!==old.revision) throw fault(409,'This booking changed at another desk. Reload the register before moving it.',{code:'stale'});
  const slot=await destination(db,input.slot_id??old.slot_id);
  if (moveOnly&&slot.id===old.slot_id) throw fault(400,'Choose a different open hour.');
  const alias=moveOnly?old.group_alias:aliasOf(input.group_alias??old.group_alias);
  try {
    const row=await db.get(`UPDATE bookings b SET room_id=s.room_id,slot_day=s.slot_day,start_hour=s.start_hour,group_alias=$4,image_url=$5,revision=b.revision+1,updated_at=NOW() FROM slots s WHERE b.id=$1 AND b.revision=$2 AND s.id=$3 AND s.room_id=$6 AND s.slot_day=$7::date AND s.start_hour=$8 AND ${windowSQL} AND ${futureSQL} RETURNING b.id`,[old.id,revision,slot.id,alias,moveOnly?old.image_url:input.image_url??old.image_url,slot.room_id,slot.day,slot.start_hour]);
    if (!row) throw fault(409,'The register changed. Reload it to see the current booking.',{code:'stale'});
    return await byId(db,row.id);
  } catch (err) {
    if (err.code==='23505'||/unique constraint|duplicate key/i.test(err.message)) throw fault(409,'That hour was just booked. Your original hour is unchanged.',{code:'taken'});
    throw err;
  }
}
async function register(db,page,userId,query='') {
  const values=userId===undefined?[]:[String(userId)];
  let where=' WHERE '+futureSQL+(values.length?' AND b.user_id=$1':'');
  if (userId===undefined && query) {
    values.push(query);
    where+=' AND (strpos(lower(b.reference),lower($1::text))>0 OR strpos(lower(b.group_alias),lower($1::text))>0)';
  }
  const count=await db.get('SELECT count(*)::int AS n FROM bookings b'+where,values);
  const pages=Math.max(1,Math.ceil(count.n/10));
  const current=Math.min(pages,Math.max(1,parseInt(page,10)||1));
  const rows=await db.all(listSQL+where+' ORDER BY b.slot_day,b.start_hour,r.channel LIMIT 10 OFFSET $'+(values.length+1),[...values,(current-1)*10]);
  return {rows,pages,current,total:count.n};
}
module.exports={today,windowSQL,listSQL,fault,integer,aliasOf,hour,range,dateLabel,ensureWeek,board,destination,create,change,byId,register};
const benches = ['Alder','Birch'];
const zone = 'America/Toronto';
const formatter = new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
const projection = 'id,bench,to_char(studio_day,\'YYYY-MM-DD\') AS studio_day,start_minute,duration,group_alias,reference,image_url,revision,created_at,updated_at';
const windowSql = "($2::date BETWEEN (clock_timestamp() AT TIME ZONE 'America/Toronto')::date AND (clock_timestamp() AT TIME ZONE 'America/Toronto')::date + 6 AND $2::date + $3::integer * INTERVAL '1 minute' >= (clock_timestamp() AT TIME ZONE 'America/Toronto'))";
function fault(status,message) {
  const e = new Error(message);
  e.statusCode = status;
  return e;
}
function nowDesk(now = new Date()) {
  const p = Object.fromEntries(formatter.formatToParts(now).map(x => [x.type,x.value]));
  return {day:p.year+'-'+p.month+'-'+p.day,minute:Number(p.hour)*60+Number(p.minute)+Number(p.second)/60+now.getMilliseconds()/60000};
}
function validDay(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(s)) return false;
  const d = new Date(s+'T12:00:00Z');
  return !Number.isNaN(d.valueOf()) && d.toISOString().slice(0,10) === s;
}
function dates(day) {
  const start = Date.parse(day+'T12:00:00Z');
  return Array.from({length:7},(_,i) => new Date(start+i*86400000).toISOString().slice(0,10));
}
function dateLabel(day,style='full') {
  const opt = style==='full' ? {weekday:'long',month:'long',day:'numeric',year:'numeric'} : style==='weekday' ? {weekday:'short'} : style==='heading' ? {weekday:'long',month:'long',day:'numeric'} : {month:'short',day:'numeric'};
  return new Intl.DateTimeFormat('en-CA',{timeZone:'UTC',...opt}).format(new Date(day+'T12:00:00Z'));
}
function clock(n) {
  const h = Math.floor(n/60);
  return (h%12 || 12)+':'+String(n%60).padStart(2,'0')+' '+(h<12?'am':'pm');
}
function interval(start,duration) { return clock(Number(start))+'–'+clock(Number(start)+Number(duration)); }
function state(rows,i,bench,length) {
  if (!rows[i][bench]) return 'taken';
  if (length===60 && !(rows[i+1] && rows[i+1][bench])) return 'half';
  return 'open';
}
async function gauge(db,query) {
  const now = nowDesk();
  const days = dates(now.day);
  const rolled = !query.day && now.minute>930;
  const day = days.includes(query.day) ? query.day : days[rolled?1:0];
  const length = String(query.minutes)==='60'?60:30;
  const claims = await db.all('SELECT bench,hour_claim,half_claim FROM reservations WHERE studio_day=$1::date',[day]);
  const busy = new Set();
  for (const c of claims) for (const n of [c.hour_claim,c.half_claim]) if (n!=null) busy.add(c.bench+':'+n);
  const rows = [];
  for (let n=600;n<960;n+=30) if (day!==now.day || n>=now.minute) rows.push({start:n,Alder:!busy.has('Alder:'+n),Birch:!busy.has('Birch:'+n)});
  const fits = rows.some((r,i) => benches.some(b => state(rows,i,b,length)==='open'));
  const signature = JSON.stringify([days[0],day,length,rows]);
  return {day,days,length,rows,rolled,fits,signature};
}
function choice(g,bench,start) {
  const i = g.rows.findIndex(r => r.start===Number(start));
  if (!benches.includes(bench) || i<0 || state(g.rows,i,bench,g.length)!=='open') return null;
  return {bench,studio_day:g.day,start_minute:g.rows[i].start,duration:g.length};
}
function cleanImage(value) {
  if (value==null || value==='') return '';
  try {
    const u = new URL(value);
    if (typeof value!=='string' || value.length>2000 || u.protocol!=='https:' || u.username || u.password) throw new Error();
    return u.href;
  } catch { throw fault(422,'Use a secure HTTPS image address or upload an image.'); }
}
function inputs(body,admin) {
  const bench = body.bench;
  const day = body.studio_day;
  const start = Number(body.start_minute);
  const duration = Number(body.duration);
  const alias = typeof body.group_alias==='string' ? body.group_alias.trim() : '';
  if (!benches.includes(bench) || !validDay(day) || !Number.isInteger(start) || start<600 || start%30 || ![30,60].includes(duration) || start+duration>960) throw fault(422,'Choose a bench and a complete interval between 10:00 am and 4:00 pm.');
  if (!alias || alias.length>40 || /[\u0000-\u001f\u007f]/.test(alias)) throw fault(422,'Enter a group alias of 1 to 40 characters on one line.');
  return [bench,day,start,duration,alias,admin?cleanImage(body.image_url):''];
}
async function claim(services,body,key,admin=false) {
  const v = inputs(body,admin);
  const ref = 'NQ-'+services.crypto.randomBytes(8).toUpperCase().match(/.{4}/g).join('-');
  const saved = await services.db.get('INSERT INTO reservations (bench,studio_day,start_minute,duration,group_alias,image_url,reference,request_key) SELECT $1,$2::date,$3::integer,$4::integer,$5,$6,$7,$8 WHERE '+windowSql+' ON CONFLICT DO NOTHING RETURNING '+projection,[...v,ref,key]);
  if (saved) return saved;
  const old = await services.db.get('SELECT '+projection+' FROM reservations WHERE request_key=$1',[key]);
  if (old && old.bench===v[0] && old.studio_day===v[1] && old.start_minute===v[2] && old.duration===v[3] && old.group_alias===v[4]) return old;
  const now = nowDesk();
  if (!dates(now.day).includes(v[1]) || (v[1]===now.day && v[2]<now.minute)) throw fault(409,'That start has passed or is outside this week. Choose another opening.');
  throw fault(409,'That time was just taken. Choose another opening.');
}
async function edit(db,id,body) {
  const v = inputs(body,true);
  try {
    const row = await db.get('UPDATE reservations SET bench=$1,studio_day=$2::date,start_minute=$3,start_minute_unused=$3 WHERE FALSE'.includes('unused') ? 'UPDATE reservations SET bench=$1,studio_day=$2::date,start_minute=$3::integer,duration=$4::integer,group_alias=$5,image_url=$6,revision=revision+1,updated_at=NOW() WHERE id=$7 AND (revision=$8 OR $8::integer IS NULL) AND ((bench=$1 AND studio_day=$2::date AND start_minute=$3 AND duration=$4) OR '+windowSql+') RETURNING '+projection : '',[...v,id,body.revision || null]);
    if (!row) throw fault(409,'This entry changed, was removed, or is outside the booking week. Refresh the ledger.');
    return row;
  } catch (e) {
    if (e.code==='23505' || /duplicate key|unique constraint/i.test(e.message)) throw fault(409,'That time was just taken. Choose another opening.');
    throw e;
  }
}
async function list(db,day) {
  return await db.all('SELECT '+projection+' FROM reservations'+(day?' WHERE studio_day=$1::date':'')+' ORDER BY studio_day DESC,start_minute,bench',day?[day]:[]);
}
module.exports = {benches,projection,fault,nowDesk,validDay,dateLabel,clock,interval,state,gauge,choice,inputs,claim,edit,list,cleanImage};
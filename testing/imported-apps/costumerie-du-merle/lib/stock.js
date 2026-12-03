const sizes=['S','M','L'];
const dayMs=86400000;
const ref=id=>'MER-'+String(id).padStart(4,'0');
const key=(id,size)=>String(id)+'-'+size;
function validDay(d) {
  if(typeof d!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(d)||d<'1900-01-01'||d>'9998-12-31') return false;
  const n=Date.parse(d+'T12:00:00Z');
  return Number.isFinite(n)&&new Date(n).toISOString().slice(0,10)===d;
}
function shift(d,n) {return new Date(Date.parse(d+'T12:00:00Z')+dayMs*n).toISOString().slice(0,10);}
function fail(code,status=400,extra={}) {throw Object.assign(new Error(code),{publicCode:code,status,extra});}
const cols='id,user_key,request_key,troupe,pickup::text AS pickup,due::text AS due,lines,status,issued::text AS issued,cancelled_on::text AS cancelled_on,receipts,image_url,created_at,updated_at';
async function snapshot(db) {
  for(let i=0;i<4;i++) {
    const stamp=await db.get('SELECT version::text,CURRENT_DATE::text AS today FROM inventory_clock WHERE id=1');
    const clothes=await db.all('SELECT * FROM costumes ORDER BY plate,id');
    const loans=await db.all('SELECT '+cols+' FROM reservations ORDER BY pickup,id');
    const after=await db.get('SELECT version::text FROM inventory_clock WHERE id=1');
    if(stamp.version===after.version) return {...stamp,clothes,loans};
  }
  fail('changed',409);
}
function ledger(state,day,exclude=0) {
  const map={};
  for(const c of state.clothes) for(const size of sizes) map[key(c.id,size)]={total:c[size.toLowerCase()],held:0,out:0,damaged:0,moves:[],late:0};
  for(const r of state.loans) {
    if(r.id===exclude||day<r.pickup||(r.cancelled_on&&day>=r.cancelled_on)) continue;
    const received={};
    for(const entry of r.receipts) if(entry.day<=day) for(const x of entry.lines) {
      const k=key(x.costume_id,x.size);
      const v=received[k]||(received[k]={sound:0,damaged:0,onDay:0});
      v.damaged+=x.damaged;
      if(entry.day<day) v.sound+=x.sound; else v.onDay+=x.sound;
      if(x.damaged&&map[k]) map[k].moves.push({id:r.id,type:'damaged',qty:x.damaged,day:entry.day});
    }
    for(const x of r.lines) {
      const k=key(x.costume_id,x.size),v=map[k];
      if(!v) continue;
      if(!r.issued||day<r.issued) {
        if(day<=r.due) {v.held+=x.qty;v.moves.push({id:r.id,type:'reserved',qty:x.qty});}
        continue;
      }
      const a=received[k]||{sound:0,damaged:0,onDay:0};
      v.damaged+=a.damaged;
      if(day>state.today&&day>r.due&&r.due>=state.today) continue;
      const out=x.qty-a.sound-a.damaged;
      v.out+=out;
      if(out>a.onDay) v.moves.push({id:r.id,type:day>r.due?'late':'issued',qty:out-a.onDay});
      if(day>r.due) v.late+=out-a.onDay;
      if(a.onDay) v.moves.push({id:r.id,type:'untilTomorrow',qty:a.onDay});
    }
  }
  for(const v of Object.values(map)) {
    v.reserved=Math.min(v.held,Math.max(0,v.total-v.out-v.damaged));
    v.gap=v.held-v.reserved;
    v.free=Math.max(0,v.total-v.damaged-v.out-v.held);
  }
  return map;
}
function boundaries(state,start,end) {
  const days=new Set([start,end]);
  for(const r of state.loans) for(const d of [r.pickup,shift(r.due,1),r.issued,r.cancelled_on,...r.receipts.flatMap(a=>[a.day,shift(a.day,1)])]) if(d&&d>=start&&d<=end) days.add(d);
  return days;
}
function minimum(state,start,end,exclude=0) {
  const min={};
  for(const day of boundaries(state,start,end)) for(const [k,v] of Object.entries(ledger(state,day,exclude))) min[k]=Math.min(min[k]??Infinity,v.free);
  return min;
}
function balance(r,x) {
  let received=0;
  for(const entry of r.receipts) for(const a of entry.lines) if(a.costume_id===x.costume_id&&a.size===x.size) received+=a.sound+a.damaged;
  return {received,left:x.qty-received};
}
function positive(v,min=1,max=9999) {return (typeof v==='number'||typeof v==='string'&&/^\d+$/.test(v))&&Number.isSafeInteger(Number(v))&&Number(v)>=min&&Number(v)<=max;}
function prepare(state,body,exclude,staff) {
  const troupe=typeof body.troupe==='string'?body.troupe.trim():'';
  if(!troupe||troupe.length>120) fail('invalidTroupe');
  const {pickup,due}=body;
  if(!validDay(pickup)||!validDay(due)||pickup<state.today||due<pickup) fail('invalidDates');
  if(!Array.isArray(body.lines)||!body.lines.length||body.lines.length>1000) fail('invalidLines');
  const set=new Map();
  for(const l of body.lines) {
    if(!l||!positive(l.costume_id,1,2147483647)||!sizes.includes(l.size)||!positive(l.qty)) fail('invalidLines');
    const id=Number(l.costume_id),k=key(id,l.size);
    set.set(k,{costume_id:id,size:l.size,qty:Number(l.qty)+(set.get(k)?.qty||0)});
    if(set.get(k).qty>9999) fail('invalidLines');
  }
  const lines=[...set.values()];
  const min=minimum(state,pickup,due,exclude);
  const conflicts=[];
  for(const l of lines) {
    const c=state.clothes.find(x=>x.id===l.costume_id);
    const available=c&&(staff||c.published)?min[key(l.costume_id,l.size)]||0:0;
    if(l.qty>available) conflicts.push({...l,available});
  }
  if(conflicts.length) fail(exclude?'unchanged':'shortage',409,{conflicts});
  return {troupe,pickup,due,lines};
}
async function write(db,build) {
  for(let i=0;i<5;i++) {
    const state=await snapshot(db);
    const op=build(state);
    if(op.cached) return op.cached;
    const sql='WITH gate AS (UPDATE inventory_clock SET version=version+1 WHERE id=1 AND version=$1 RETURNING id) '+op.sql;
    const row=await db.get(sql,[state.version,...op.args]);
    if(row) return row;
  }
  fail('changed',409);
}
function safeLoan(r) {
  const {user_key,request_key,...rest}=r;
  return {...rest,reference:ref(r.id)};
}
async function reserve(db,body,owner,staff=false,id=0) {
  return await write(db,state=>{
    if(!id&&(owner||staff)&&typeof body.request_key==='string'&&/^[-a-zA-Z0-9]{16,80}$/.test(body.request_key)) {
      const exists=state.loans.find(r=>r.user_key===owner&&r.request_key===body.request_key);
      if(exists) return {cached:exists};
    }
    if(!id&&(typeof body.request_key!=='string'||!/^[-a-zA-Z0-9]{16,80}$/.test(body.request_key))) fail('fieldError');
    if(id&&state.loans.find(r=>r.id===id)?.status!=='waiting') fail('stateError',409);
    const p=prepare(state,body,id,staff);
    const args=[p.troupe,p.pickup,p.due,JSON.stringify(p.lines)];
    const img=body.image_url||'';
    if(img&&!/^https:\/\/[^\s]+$/.test(img)) fail('fieldError');
    return id?{sql:'UPDATE reservations SET troupe=$2,pickup=$3,due=$4,lines=$5::jsonb,image_url=COALESCE($7,image_url),updated_at=NOW() FROM gate WHERE reservations.id=$6 RETURNING reservations.*',args:[...args,id,body.image_url??null]}:{sql:'INSERT INTO reservations(troupe,pickup,due,lines,user_key,request_key,image_url) SELECT $2,$3::date,$4::date,$5::jsonb,$6,$7,$8 FROM gate RETURNING *',args:[...args,owner,body.request_key,img]};
  });
}
async function transition(db,id,action,body) {
  return await write(db,state=>{
    const r=state.loans.find(x=>x.id===id);
    if(!r) fail('missing',404);
    if(action==='delete') {
      if(r.status!=='cancelled'||r.issued) fail('protect',409);
      return {sql:'DELETE FROM reservations USING gate WHERE reservations.id=$2 RETURNING reservations.id',args:[id]};
    }
    if(action==='pickup'||action==='cancel') {
      if(r.status!=='waiting') fail('stateError',409);
      if(action==='pickup') {
        if(state.today<r.pickup||state.today>r.due) fail('pickupWindow',409);
        prepare(state,{...r,pickup:state.today},id,true);
      }
      const set=action==='pickup'?"status='out',issued=CURRENT_DATE":"status='cancelled',cancelled_on=CURRENT_DATE";
      return {sql:'UPDATE reservations SET '+set+',updated_at=NOW() FROM gate WHERE reservations.id=$2 RETURNING reservations.*',args:[id]};
    }
    if(action!=='return') fail('stateError',409);
    if(typeof body.receipt_key!=='string'||!/^[-a-zA-Z0-9]{16,80}$/.test(body.receipt_key)) fail('fieldError');
    if(r.receipts.some(e=>e.key===body.receipt_key)) return {cached:r};
    if(!['out','partial'].includes(r.status)) fail('stateError',409);
    if(body.revision!==r.receipts.length) fail('changed',409);
    if(!Array.isArray(body.lines)||!body.lines.length||body.lines.length>r.lines.length) fail('badReturn');
    const lines=[],seen=new Set();
    for(const l of body.lines) {
      if(!l||!positive(l.costume_id,1,2147483647)) fail('badReturn');
      const costumeId=Number(l.costume_id);
      const x=r.lines.find(a=>a.costume_id===costumeId&&a.size===l.size);
      const k=key(costumeId,l.size),sound=Number(l.sound),damaged=Number(l.damaged);
      if(!x||seen.has(k)||!positive(l.sound,0)||!positive(l.damaged,0)||sound+damaged>balance(r,x).left) fail('badReturn');
      seen.add(k);
      if(sound+damaged) lines.push({costume_id:x.costume_id,size:x.size,sound,damaged});
    }
    if(!lines.length) fail('badReturn');
    const receipts=[...r.receipts,{day:state.today,key:body.receipt_key,lines}];
    const status=r.lines.every(x=>balance({...r,receipts},x).left===0)?'closed':'partial';
    return {sql:'UPDATE reservations SET status=$2,receipts=$3::jsonb,updated_at=NOW() FROM gate WHERE reservations.id=$4 RETURNING reservations.*',args:[status,JSON.stringify(receipts),id]};
  });
}
module.exports={sizes,ref,key,validDay,shift,fail,cols,snapshot,ledger,minimum,boundaries,balance,positive,write,reserve,transition,safeLoan};
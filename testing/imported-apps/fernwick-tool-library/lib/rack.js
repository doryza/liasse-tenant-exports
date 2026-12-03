const {fail} = require('./site');
const categories = ['Workshop','Garden','Measuring'];
const states = ['Available','Borrowed','Maintenance'];
const drawings = ['drill','sander','trowel','secateurs','tape','level'];
const common = 'id,unit_no,name,category,drawing,description,image_url,state';
const privateFields = ",borrower_alias,to_char(due_date,'YYYY-MM-DD') AS due_date,renewed,revision";
async function initialize(db,zone) {
  const name = String(zone || 'UTC').slice(0,80);
  const valid = await db.get('SELECT name FROM pg_timezone_names WHERE name=$1',[name]);
  await db.run("INSERT INTO admin_settings(key,value) VALUES ('_p_rack_zone',$1) ON CONFLICT(key) DO NOTHING",[valid ? name : 'UTC']);
  await db.run("UPDATE tools SET due_date=(NOW() AT TIME ZONE (SELECT value FROM admin_settings WHERE key='_p_rack_zone'))::date+demo_offset,demo_offset=NULL WHERE demo_offset IS NOT NULL AND state='Borrowed' AND due_date IS NULL");
}
async function day(db) {
  const row = await db.get("SELECT to_char(NOW() AT TIME ZONE COALESCE((SELECT value FROM admin_settings WHERE key='_p_rack_zone'),'UTC'),'YYYY-MM-DD') AS today");
  return row.today;
}
function tomorrow(d) {
  const date = new Date(d+'T12:00:00Z');
  date.setUTCDate(date.getUTCDate()+1);
  return date.toISOString().slice(0,10);
}
async function inventory(db,q,staff) {
  const today = await day(db);
  const category = categories.includes(q.category) ? q.category : '';
  const state = states.includes(q.state) ? q.state : '';
  const overdue = staff && q.overdue==='1';
  const board = await db.all('SELECT id,unit_no,name,drawing,state FROM tools ORDER BY unit_no');
  const rows = await db.all('SELECT '+common+(staff ? privateFields : '')+" FROM tools WHERE ($1='' OR category=$1) AND ($2='' OR state=$2) AND (NOT $3::boolean OR (state='Borrowed' AND due_date<$4::date)) ORDER BY unit_no",[category,state,overdue,today]);
  const pages = Math.max(1,Math.ceil(rows.length/10));
  const page = Math.max(1,Math.min(pages,parseInt(q.page,10)||1));
  const url = n=>'.?'+new URLSearchParams({category,state,overdue:overdue?'1':'0',page:String(n)});
  return {board,items:rows.slice((page-1)*10,page*10),count:rows.length,ready:board.filter(x=>x.state==='Available').length,filters:{category,state,overdue},page,pages,url,staff,today,categories,states};
}
async function unit(db,id,staff) {
  const n = Number(id);
  if (!Number.isSafeInteger(n) || n<1 || n>2147483647) fail(404,'This unit is no longer on the rack.');
  const item = await db.get('SELECT '+common+(staff ? privateFields : '')+' FROM tools WHERE id=$1',[n]);
  if (!item) fail(404,'This unit is no longer on the rack.');
  const today = await day(db);
  return {item,staff,today,nextDue:tomorrow(staff && item.due_date>today ? item.due_date : today)};
}
async function change(db,id,input) {
  const rev = Number(input.revision);
  if (!Number.isInteger(rev) || rev<1 || rev>2147483647) fail(400,'Reopen the unit sheet before making this change.');
  if (!/^\d{1,9}$/.test(String(id))) fail(404,'Unit not found.');
  const args = [Number(id),rev];
  let update,guard;
  const op = input.action;
  if (op==='checkout' || op==='renew') {
    const due = String(input.due_date || '');
    const checked = new Date(due+'T12:00:00Z');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(due) || !Number.isFinite(checked.getTime()) || checked.toISOString().slice(0,10)!==due || due<'1000-01-01' || due>'9998-12-31') fail(422,'Choose a valid due date.');
    const today = await day(db);
    if (due<today || (op==='renew' && due<=today)) fail(422,op==='renew'?'Choose a date later than today and the current due date.':'Choose today or a later due date.');
    args.push(due);
    if (op==='checkout') {
      const alias = String(input.borrower_alias || '').trim();
      if (!alias || alias.length>48 || /[\x00-\x1f]/.test(alias)) fail(422,'Enter a borrower alias between 1 and 48 characters.');
      args.push(alias);
      update = "state='Borrowed',borrower_alias=$4,due_date=$3::date,renewed=FALSE";
      guard = "state='Available'";
    } else {
      update = 'due_date=$3::date,renewed=TRUE';
      guard = "state='Borrowed' AND renewed=FALSE AND due_date<$3::date";
    }
  } else if (op==='return') {
    update = "state='Available',borrower_alias=NULL,due_date=NULL,renewed=FALSE,demo_offset=NULL";
    guard = "state='Borrowed'";
  } else if (op==='maintenance' || op==='restore') {
    update = op==='maintenance'?"state='Maintenance'":"state='Available'";
    guard = op==='maintenance'?"state='Available'":"state='Maintenance'";
  } else fail(400,'Choose a circulation action from the unit sheet.');
  const result = await db.get('UPDATE tools SET '+update+',revision=revision+1,updated_at=NOW() WHERE id=$1 AND revision=$2 AND '+guard+" RETURNING id,unit_no,name,to_char(due_date,'YYYY-MM-DD') AS due_date",args);
  if (!result) fail(409,op==='renew'?'Not renewed. Check the current loan and choose a later date if renewal is still available.':'The unit changed before this action could be saved. Check its current state.');
  const label = '#'+String(result.unit_no).padStart(2,'0')+' '+result.name;
  let receipt;
  if (op==='checkout' || op==='renew') {
    const due = new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',timeZone:'UTC'}).format(new Date(result.due_date+'T12:00:00Z'));
    receipt = (op==='checkout'?'checked out.':'renewed.')+' Due '+due+'.';
  } else if (op==='return') {
    receipt = 'returned. Available again.';
  } else {
    receipt = op==='maintenance'?'is under maintenance.':'is available again.';
  }
  return {success:true,message:label+' '+receipt};
}
module.exports = {categories,states,drawings,initialize,day,inventory,unit,change};
const D = require('./desk');
const image = {name:'image_url',label:'Image',type:'image',placeholder:'Upload a studio illustration',description:'Optional studio artwork. A landscape image around 800 × 600 px works best. Upload only public artwork, never personal information.'};
const times = Array.from({length:12},(_,i) => String(600+i*30));
const modules = [{key:'posts',singular:'post',label:'Desk notes',icon:'edit',fields:[{name:'title',label:'Title',type:'text',required:true,maxLength:180,description:'The heading of this note in the desk guide.',placeholder:'Keep the slip'},{name:'category',label:'Topic',type:'text',maxLength:50,description:'A short subject label above the note.',placeholder:'Confirmation'},{name:'content',label:'Note',type:'textarea',required:true,maxLength:6000,description:'Explain one part of the booking process in plain English.',placeholder:'Copy the reference before you leave your confirmation.'},image,{name:'published',label:'Published',type:'boolean',default:true,description:'Checked notes appear in the guide. Uncheck to keep a draft.',placeholder:'Shown in guide'}]},{key:'reservations',singular:'reservation',label:'Reservations',icon:'calendar',fields:[{name:'bench',label:'Bench',type:'select',options:D.benches,required:true,description:'Only this bench is held for the group.',placeholder:'Alder'},{name:'studio_day',label:'Toronto date',type:'date',required:true,description:'Choose today or one of the next six studio dates for a new booking.',placeholder:'Studio date'},{name:'start_minute',label:'Start time',type:'select',required:true,options:times,optionLabels:times.map(n => D.clock(Number(n))),description:'Times are local to Toronto. Elapsed starts cannot be claimed.',placeholder:'10:00 am'},{name:'duration',label:'Length in minutes',type:'select',options:['30','60'],required:true,description:'An hour claims two adjacent half-hours together.',placeholder:'30'},{name:'group_alias',label:'Group alias',type:'text',required:true,maxLength:40,description:'Private made-up name for the staff ledger, up to 40 characters.',placeholder:'Tin Finch'},{...image,description:'Optional artwork for the admin record, 800 × 600 px. Uploaded files are public; do not upload private booking details.'}]}];
function postValues(body) {
  const title = String(body.title || '').trim();
  const content = String(body.content || '').trim();
  const category = String(body.category || '').trim();
  if (!title || title.length>180 || !content || content.length>6000 || category.length>50) throw D.fault(422,'Add a title and note within the field limits.');
  return [title,category,content,D.cleanImage(body.image_url),[true,1,'1','true'].includes(body.published)?1:0];
}
async function items(db,key) {
  return key==='posts' ? await db.all('SELECT * FROM posts ORDER BY id DESC') : await D.list(db);
}
async function save(services,key,id,body) {
  if (key==='reservations') return id ? await D.edit(services.db,id,body) : await D.claim(services,body,services.crypto.randomBytes(24),true);
  const v = postValues(body);
  const row = id ? await services.db.get('UPDATE posts SET title=$1,category=$2,content=$3,image_url=$4,published=$5,updated_at=NOW() WHERE id=$6 RETURNING *',[...v,id]) : await services.db.get('INSERT INTO posts (title,category,content,image_url,published) VALUES ($1,$2,$3,$4,$5) RETURNING *',v);
  if (!row) throw D.fault(404,'This note was removed. Refresh the list.');
  return row;
}
async function stats(services) {
  const visits = await services.db.get("SELECT count(*)::int AS total,count(*) FILTER (WHERE created_at >= NOW()-INTERVAL '7 days')::int AS recent FROM site_visits");
  const totals = await services.db.get('SELECT (SELECT count(*) FROM reservations)::int AS reservations,(SELECT count(*) FROM posts)::int AS posts');
  const [userCount,pushSubscriberCount] = await Promise.all([services.auth.getUserCount(),services.push.getSubscriptionCount()]);
  return {userCount,pushSubscriberCount,totalVisits:visits.total,recentVisits:visits.recent,...totals};
}
module.exports = {modules,items,save,stats};
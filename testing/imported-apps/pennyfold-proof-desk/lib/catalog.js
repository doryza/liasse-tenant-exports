const {settingsDefaults,words} = require('./copy');
function field(name,type,label,description,placeholder,extra={}) {
  return {name,type,label,description,placeholder,...extra};
}
const image = field('image_url','image','Illustration','Use a landscape illustration, ideally 1200 × 900 pixels. Upload an image or paste its HTTPS address.','HTTPS image address');
const visibility = field('published','boolean','Visible in the drawer','Check to show this entry in the postcard drawer. Uncheck to keep it off the public desk.','',{default:true});
const modules = [{key:'club_prints',singular:'club_print',label:'Club prints',itemLabel:'club print',icon:'image',fields:[field('title','text','Club name','The name printed beside this sample postcard.','Northbank Ramblers',{required:true,maxLength:120}),field('caption','textarea','Print caption','Describe the ink, subject or detail to look for in the print.','A cream footpath winds between two banks of blue.',{required:true,maxLength:500}),image,visibility]},{key:'posts',singular:'post',label:'Counter notes',itemLabel:'counter note',icon:'edit',fields:[field('title','text','Question or heading','The line visitors open in the counter notes.','Can we read the ticket again?',{required:true,maxLength:180}),field('content','textarea','Answer','The explanation under that heading. Separate paragraphs with a blank line.','Keep the link from your receipt.',{maxLength:5000}),field('category','text','Filing label','A short label to help staff find this note in the notebook.','Keeping a receipt',{maxLength:60}),image,visibility]}];
function validImage(v) {
  if (!v || v==='public/art/envelope-proof.svg') return true;
  try {
    const url = new URL(v);
    return url.protocol==='https:' && !url.username && !url.password && v.length<=2048;
  } catch { return false; }
}
function validate(module,body) {
  const values = [];
  for (const f of module.fields) {
    if (f.type==='boolean') {
      const input = body[f.name]===undefined ? f.default : body[f.name];
      if (![true,false,1,0,'1','0','true','false'].includes(input)) return {error:'Choose whether this entry is visible.'};
      values.push([true,1,'true','1'].includes(input) ? 1 : 0);
      continue;
    }
    const value = body[f.name]===undefined || body[f.name]===null ? '' : body[f.name];
    if (typeof value!=='string') return {error:'Check the '+f.label.toLowerCase()+' field.'};
    const text = value.trim();
    if (f.required && !text) return {error:'Enter the '+f.label.toLowerCase()+'.'};
    if (text.length>(f.maxLength || 2048)) return {error:f.label+' is too long.'};
    if (f.type==='image' && !validImage(text)) return {error:'Use a secure HTTPS image address or upload an image.'};
    values.push(text);
  }
  return {values};
}
async function list(db,m) {
  return await db.all('SELECT * FROM '+m.key+' ORDER BY id DESC');
}
async function write(db,m,values,id) {
  const names = m.fields.map(f=>f.name);
  if (!id) return await db.get('INSERT INTO '+m.key+' ('+names.join(',')+') VALUES ('+names.map((_,i)=>'$'+(i+1)).join(',')+') RETURNING *',values);
  return await db.get('UPDATE '+m.key+' SET '+names.map((n,i)=>n+'=$'+(i+1)).join(',')+',updated_at=NOW() WHERE id=$'+(names.length+1)+' RETURNING *',[...values,id]);
}
const editableSettings = [...Object.keys(settingsDefaults),'contact_email','contact_phone','business_address',...Object.keys(words).map(k=>'text_'+k+'_en')];
async function stats(services) {
  const db = services.db;
  const visits = await db.get("SELECT COUNT(*)::int AS total,COUNT(*) FILTER (WHERE created_at>NOW()-INTERVAL '7 days')::int AS recent FROM site_visits");
  const counts = {};
  for (const table of ['club_prints','posts','receipts']) counts[table] = (await db.get('SELECT COUNT(*)::int AS n FROM '+table)).n;
  let userCount = null;
  let pushSubscriberCount = null;
  try { userCount = await services.auth.getUserCount(); } catch {}
  try { pushSubscriberCount = await services.push.getSubscriptionCount(); } catch {}
  return {userCount,pushSubscriberCount,totalVisits:visits.total,recentVisits:visits.recent,...counts};
}
async function recent(db,offset=0) {
  return await db.all('SELECT reference,quantity,total_cents,envelope_count,created_at FROM receipts ORDER BY created_at DESC,reference DESC LIMIT 10 OFFSET $1',[offset]);
}
module.exports = {modules,validImage,validate,list,write,editableSettings,stats,recent};
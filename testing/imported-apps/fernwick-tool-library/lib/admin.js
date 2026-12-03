const {categories,drawings,day} = require('./rack');
const {fail} = require('./site');
const f = (name,label,type,description,placeholder,extra={})=>({name,label,type,description,placeholder,...extra});
const image = f('image_url','Reference image','image','Optional image for the unit sheet or guide. A 900 × 675 illustration works well.','Choose an image or enter its HTTPS address.');
const modules = [{key:'tools',label:'Numbered tools',icon:'tool',fields:[f('unit_no','Unit number','number','Permanent number printed on the rack and unit sheet.','7',{required:true,min:1,max:9999,step:1}),f('name','Tool name','text','Name shown beside the unit number in the register.','Cordless drill',{required:true,maxLength:100}),f('category','Category','select','Choose the section used by the category filter.','Workshop',{options:categories,required:true}),f('drawing','Rack profile','select','Silhouette that hangs in this unit’s rack slot.','drill',{options:drawings,required:true}),f('description','Unit notes','textarea','Describe the tool and any parts that belong with it.','The battery stays with this numbered unit.',{maxLength:2000}),image]},{key:'posts',label:'Desk guide',icon:'book',fields:[f('title','Heading','text','Heading for this note in the desk guide.','Read the shapes',{required:true,maxLength:160}),f('category','Topic','text','Short topic printed beside the guide note.','At the rack',{maxLength:60}),f('content','Instructions','textarea','Use short paragraphs. These instructions appear in the public guide.','A solid ivory tool is available.',{required:true,maxLength:6000}),image,f('published','Publish note','boolean','Checked notes appear in the guide. Uncheck to keep a draft.','',{default:true})]}];
const settingsFields = [{name:'staff_ids',type:'textarea',label:'Restrict the demo desk',description:'Optional comma-separated verified user IDs. Leave empty to let any signed-in demo participant use FERNWICK. Enter IDs to restrict the desk to those users and signed-in owners.'}];
function clean(fields,b) {
  const result = {};
  for (const field of fields) {
    const v = b[field.name];
    if (field.type==='boolean') {
      result[field.name] = [true,1,'true','1','on'].includes(v)?1:0;
      continue;
    }
    let value = typeof v==='string' || typeof v==='number' ? String(v).trim() : '';
    if (field.required && !value) fail(422,'Enter '+field.label.toLowerCase()+'.');
    if (value.length>(field.maxLength||2048)) fail(422,field.label+' is too long.');
    if (field.type==='number') {
      value = Number(value);
      if (!Number.isInteger(value) || value<field.min || value>field.max) fail(422,'Choose a unit number from 1 to 9999.');
    }
    if (field.options && !field.options.includes(value)) fail(422,'Choose a listed '+field.label.toLowerCase()+'.');
    if (field.type==='image' && value && !/^https:\/\/[^\s]+$/i.test(value)) fail(422,'Use an HTTPS image address or upload an image.');
    result[field.name] = value;
  }
  return result;
}
async function list(db,m) {
  if (m.key==='tools') {
    const today = await day(db);
    return await db.all(`SELECT tools.*, to_char(due_date,'YYYY-MM-DD') AS due_label,
      (state='Borrowed' AND due_date IS NOT NULL AND due_date < $1::date) AS overdue
      FROM tools ORDER BY unit_no`,[today]);
  }
  return await db.all('SELECT * FROM posts ORDER BY id');
}
async function save(db,m,b,id) {
  const data = clean(m.fields,b);
  const cols = Object.keys(data);
  const args = Object.values(data);
  const slots = cols.map((_,i)=>'$'+(i+1));
  if (!id) return await db.get('INSERT INTO '+m.key+' ('+cols.join(',')+') VALUES ('+slots.join(',')+') RETURNING *',args);
  args.push(id);
  let extra = '';
  if (m.key==='tools' && b.revision!==undefined) {
    args.push(Number(b.revision));
    extra = ' AND revision=$'+args.length;
  }
  const result = await db.get('UPDATE '+m.key+' SET '+cols.map((c,i)=>c+'='+slots[i]).join(',')+',updated_at=NOW()'+(m.key==='tools'?',revision=revision+1':'')+' WHERE id=$'+(cols.length+1)+extra+' RETURNING *',args);
  if (!result) fail(409,'This record changed or was removed. Reload the list before editing.');
  return result;
}
async function stats(services) {
  const row = await services.db.get("SELECT (SELECT COUNT(*)::int FROM tools) AS tools,(SELECT COUNT(*)::int FROM posts) AS posts,COUNT(*)::int AS total,COUNT(*) FILTER(WHERE created_at>NOW()-INTERVAL '7 days')::int AS recent FROM site_visits");
  return {userCount:await services.auth.getUserCount(),pushSubscriberCount:await services.push.getSubscriptionCount(),totalVisits:row.total,recentVisits:row.recent,tools:row.tools,posts:row.posts};
}
module.exports = {modules,settingsFields,list,save,stats};
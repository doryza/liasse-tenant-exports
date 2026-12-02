const {fault,clean}=require('./register');
function modules(t,lang,gear){
 const f=(name,type,label,description,placeholder,extra={})=>({name,type,label,description,placeholder,...extra});
 return [{key:'requests',single:'request',label:t.requests,icon:'list',help:t.requests_help,fields:[f('reference','text',t.reference,t.ref_help,'QA-017',{required:true,maxLength:40}),f('equipment_id','select',t.equipment,t.item_help,t.choose,{required:true,options:gear.map(g=>String(g.id)),optionLabels:Object.fromEntries(gear.map(g=>[g.id,g['name_'+lang]]))}),f('borrower_alias','text',t.alias,t.alias_help,'Mistral-04',{required:true,maxLength:60}),f('status','readonly',t.status,t.status_help,t.received)]},{key:'equipment',single:'equipment',label:t.equipment,icon:'package',help:t.inventory_help,fields:[f('kind','select',t.kind,t.kind_help,t.choose,{required:true,options:['tripod','projector'],optionLabels:{tripod:t.tripod,projector:t.projector}}),f('name_fr','text',t.name_fr,t.name_fr_help,'Trépied QA',{required:true,maxLength:80}),f('name_en','text',t.name_en,t.name_en_help,'QA Tripod',{required:true,maxLength:80}),f('image_url','image',t.image,t.image_help,t.image_url)]},{key:'posts',single:'post',label:t.posts,icon:'edit',help:t.posts_help,fields:[f('title','text',t.title,t.title_help,t.title_ex,{required:true,maxLength:160}),f('content','textarea',t.body,t.body_help,t.body_ex,{maxLength:8000}),f('category','text',t.category,t.category_help,t.category_ex,{maxLength:60}),f('image_url','image',t.image,t.note_image_help,t.image_url),f('published','boolean',t.published,t.published_help,'',{default:false})]}];
}
function goodImage(v){
 if(!v) return true;
 try{
  const url=new URL(v);
  return url.protocol==='https:'&&!url.username&&!url.password&&v.length<=2048;
 }catch{return false;}
}
async function write(db,m,body,id){
 let old=null;
 if(id){
  old=await db.get('SELECT * FROM '+m.key+' WHERE id=$1',[id]);
  if(!old) throw fault(404,'not_found');
 }
 const names=[];
 const values=[];
 for(const f of m.fields){
  const raw=Object.prototype.hasOwnProperty.call(body,f.name)?body[f.name]:old?old[f.name]:f.default;
  let v=clean(raw);
  if(f.type==='boolean') v=[true,1,'1','true','on'].includes(raw)?1:0;
  else if((f.required&&!v)||v.length>(f.maxLength||2048)||v.includes('\u0000')||(f.type==='select'&&!f.options.includes(v))||(f.type==='image'&&!goodImage(v))) throw fault(422,'invalid');
  if(old&&f.name==='kind'&&old.kind!==v) throw fault(422,'immutable');
  names.push(f.name);
  values.push(v);
 }
 const markers=values.map((_,i)=>'$'+(i+1));
 const sql=id?'UPDATE '+m.key+' SET '+names.map((n,i)=>n+'='+markers[i]).join(',')+',updated_at=NOW() WHERE id=$'+(values.length+1)+' RETURNING *':'INSERT INTO '+m.key+' ('+names.join(',')+') VALUES ('+markers.join(',')+') RETURNING *';
 try{
  const row=await db.get(sql,id?[...values,id]:values);
  if(!row) throw fault(404,'not_found');
  return row;
 }catch(e){
  if(e.code==='23505') throw fault(409,'slot_used');
  throw e;
 }
}
async function settings(db){return Object.fromEntries((await db.all('SELECT key,value FROM admin_settings')).map(r=>[r.key,r.value]));}
async function configure(services){
 const c=services.config||{};
 for(const [key,v] of Object.entries({business_name:c.businessName||c.displayName,contact_email:c.contactEmail,contact_phone:c.contactPhone,business_address:c.businessAddress})) if(v) await services.db.run('INSERT INTO admin_settings (key,value) VALUES ($1,$2) ON CONFLICT (key) DO NOTHING',[key,String(v)]);
}
async function stats(services){
 const data=await services.db.get("SELECT (SELECT COUNT(*) FROM requests) AS requests,(SELECT COUNT(*) FROM equipment) AS equipment,(SELECT COUNT(*) FROM posts) AS posts,COUNT(*) AS visits,COUNT(*) FILTER (WHERE created_at>NOW()-INTERVAL '7 days') AS recent FROM site_visits");
 const [userCount,pushSubscriberCount]=await Promise.all([services.auth.getUserCount(),services.push.getSubscriptionCount()]);
 return {userCount:Number(userCount),pushSubscriberCount:Number(pushSubscriberCount),totalVisits:Number(data.visits),recentVisits:Number(data.recent),counts:{requests:Number(data.requests),equipment:Number(data.equipment),posts:Number(data.posts)}};
}
module.exports={modules,goodImage,write,settings,configure,stats};
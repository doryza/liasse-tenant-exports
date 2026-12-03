const {posts,planches}=require('./modules');
function fail(message,status=400){
 const e=new Error(message);
 e.status=status;
 throw e;
}
function imageUrl(v){
 if(!v) return '';
 try{
  const u=new URL(v);
  if(u.protocol==='https:'&&!u.username&&!u.password&&v.length<=2048) return u.href;
 }catch{}
 fail('Indiquez une adresse HTTPS valide pour le dessin.');
}
function fields(module,body,prior={}){
 const data={};
 for(const f of module.fields){
  let v=body[f.name]??prior[f.name]??f.default??'';
  if(f.type==='boolean') v=[true,1,'1','true','on'].includes(v)?1:0;
  else if(f.type==='number'){
   if(v===''&&f.name==='plate_id') v=null;
   else{
    v=Number(v);
    if(!Number.isFinite(v)||v<f.min||v>f.max||(f.step===1&&!Number.isInteger(v))) fail('Valeur incorrecte : '+f.label+'.');
   }
  }else{
   if(typeof v!=='string') fail('Vérifiez le champ « '+f.label+' ».');
   v=v.trim();
   if(v.length>(f.maxLength||2048)) fail('Raccourcissez le champ « '+f.label+' ».');
   if(f.type==='image') v=imageUrl(v);
  }
  if(f.required&&(v===''||v==null)) fail('Renseignez le champ « '+f.label+' ».');
  data[f.name]=v;
 }
 data.crop_x=Math.min(100-data.crop_size,data.crop_x);
 data.crop_y=Math.min(100-data.crop_size*1.5,data.crop_y);
 return data;
}
function validatePublished(d){
 if(!d.title||!d.category||!d.intro||!d.content) fail('Avant de publier, renseignez le titre, les sujets, le chapeau et le corps du récit.');
 if((d.image_url||d.plate_id)&&(!d.caption||!d.alt_text||!d.detail)) fail('Pour publier cette planche, ajoutez sa légende, sa description accessible et le nom du détail.');
}
const base=`SELECT p.*,a.id AS art_id,a.setting_key AS library_setting,CASE WHEN COALESCE(p.image_url,'')<>'' THEN p.image_url ELSE COALESCE(NULLIF(s.value,''),a.image_url,'') END AS art,CASE WHEN COALESCE(p.image_url,'')='' THEN a.setting_key END AS art_setting FROM posts p LEFT JOIN planches a ON a.id=p.plate_id LEFT JOIN admin_settings s ON s.key=a.setting_key`;
const order=' ORDER BY p.published_at DESC NULLS LAST,p.id DESC';
async function library(db){
 return await db.all("SELECT a.*,COALESCE(NULLIF(s.value,''),a.image_url) AS image_url FROM planches a LEFT JOIN admin_settings s ON s.key=a.setting_key ORDER BY a.id");
}
function fold(expr){
 return "translate(replace(replace(lower("+expr+"),'œ','oe'),'æ','ae'),'àâäáçéèêëîïíôöòóùûüúÿ','aaaaceeeei iioooouuuuy')".replace('i ii','iii');
}
async function archives(db,query,page){
 const normalized=query.toLocaleLowerCase('fr').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/œ/g,'oe').replace(/æ/g,'ae');
 const where=" WHERE p.published=1 AND (strpos("+fold('p.title')+",$1)>0 OR strpos("+fold("COALESCE(p.category,'')")+",$1)>0)";
 const total=Number((await db.get('SELECT count(*) AS n FROM posts p'+where,[normalized])).n);
 const pages=Math.max(1,Math.ceil(total/10));
 const current=Math.min(pages,Math.max(1,parseInt(page,10)||1));
 const items=await db.all(base+where+order+' LIMIT 10 OFFSET $2',[normalized,(current-1)*10]);
 return {items,total,pages,current,q:query};
}
async function savePost(services,body,prior,editor){
 const db=services.db;
 const d=fields(posts,body,prior||{});
 if(editor) d.published=0;
 if(d.plate_id&&!await db.get('SELECT id FROM planches WHERE id=$1',[d.plate_id])) fail('Cette planche ne figure plus dans l’atelier. Choisissez un autre dessin.');
 if(d.published) validatePublished(d);
 const keys=Object.keys(d);
 const values=Object.values(d);
 if(!prior){
  const stem=d.title.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,70)||'carnet';
  const slug=stem+'-'+services.crypto.randomUUID().slice(0,8);
  values.push(slug);
  return await db.get('INSERT INTO posts('+keys.join(',')+',slug,published_at) VALUES('+values.map((_,i)=>'$'+(i+1)).join(',')+','+(d.published?'NOW()':'NULL')+') RETURNING *',values);
 }
 const rev=body.revision==null&&!editor?prior.revision:Number(body.revision);
 values.push(prior.id,rev);
 const date=d.published?(prior.published?'published_at':'NOW()'):'published_at';
 const row=await db.get('UPDATE posts SET '+keys.map((k,i)=>k+'=$'+(i+1)).join(',')+',published_at='+date+',revision=revision+1,updated_at=NOW() WHERE id=$'+(keys.length+1)+' AND revision=$'+(keys.length+2)+(editor?' AND published=0':'')+' RETURNING *',values);
 if(!row) fail('Ce carnet a été modifié ailleurs. Rechargez la page avant de reprendre votre texte.',409);
 return row;
}
async function savePlate(db,body,prior){
 const d=fields(planches,body,prior||{});
 const keys=Object.keys(d);
 const vals=Object.values(d);
 let row;
 if(prior){
  row=await db.get('UPDATE planches SET '+keys.map((k,i)=>k+'=$'+(i+1)).join(',')+',updated_at=NOW() WHERE id=$'+(keys.length+1)+' RETURNING *',[...vals,prior.id]);
  if(prior.setting_key) await db.run('INSERT INTO admin_settings(key,value) VALUES($1,$2) ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value,updated_at=NOW()',[prior.setting_key,d.image_url]);
 }else row=await db.get('INSERT INTO planches('+keys.join(',')+') VALUES('+vals.map((_,i)=>'$'+(i+1)).join(',')+') RETURNING *',vals);
 return row;
}
module.exports={base,order,library,archives,savePost,savePlate,validatePublished,fail,imageUrl};
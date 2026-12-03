function field(name,label,type,description,placeholder,extra={}){return {name,label,type,description,placeholder,...extra};}
const photo=field('image_url','Photographie','image','Vue de la pâtisserie en lumière latérale. Format conseillé : 1200 × 900 px.','Adresse HTTPS de la photographie');
const modules=[{key:'products',single:'product',label:'Pâtisseries',icon:'package',fields:[field('name','Nom','text','Nom présenté dans la boutique et conservé sur le bon.','Cannelé vanille',{required:true,maxLength:120}),field('description','Texture','textarea','Une phrase courte sous le nom de la pâtisserie.','Croûte caramélisée, cœur vanillé.',{required:true,maxLength:600}),photo,field('stock','Stock en pièces','number','Nombre de pièces disponibles, tous formats confondus.','30',{min:0,max:1000000,step:1,required:true}),field('price4_cents','Boîte de 4 · cents CA','number','Prix entier en cents. Saisissez 1480 pour afficher 14,80 $ CA.','1480',{min:1,max:1000000,step:1,required:true}),field('price6_cents','Boîte de 6 · cents CA','number','Prix entier en cents de la boîte de six.','2220',{min:1,max:1000000,step:1,required:true}),field('active','Proposer à la boutique','boolean','Coché : la pâtisserie est proposée. Décoché : elle ne peut plus être commandée.','',{default:true})]},{key:'posts',single:'post',label:'Notes éditoriales',icon:'edit',fields:[field('title','Titre','text','Titre de la note dans les archives éditoriales.','Lire un bon de comptoir',{required:true,maxLength:200}),field('content','Texte','textarea','Texte de travail du comptoir, conservé sans rubrique publique.','Décrivez une pratique du comptoir.',{maxLength:10000}),field('category','Rubrique','text','Classe les notes dans votre espace de gestion.','Conditionnement',{maxLength:80}),{...photo,description:'Photo jointe à la note. Format conseillé : 1200 × 900 px.'},field('published','Note finalisée','boolean','Coché : note finalisée. Décoché : brouillon. Les notes restent dans cet espace.','',{default:false})]}];
function fault(message,status=400){const e=new Error(message);e.status=status;return e;}
function validId(v){return /^\d{1,10}$/.test(String(v))&&Number(v)>0&&Number(v)<=2147483647;}
function safeImage(value){
  if(!value) return '';
  let url;
  try{url=new URL(value);}catch{throw fault('Indiquez une adresse HTTPS valide pour la photo.');}
  if(url.protocol!=='https:'||url.username||url.password||value.length>2000) throw fault('La photo doit avoir une adresse HTTPS sans identifiant.');
  return value;
}
function values(mod,body){
  return mod.fields.map(f=>{
    const v=body[f.name];
    if(f.type==='boolean') return [true,1,'1','true','on'].includes(v)?1:0;
    if(f.type==='number'){
      const n=Number(v);
      if(v===undefined||v===null||String(v).trim()===''||!Number.isSafeInteger(n)||n<f.min||n>f.max) throw fault(f.label+' : entrez un entier de '+f.min+' à '+f.max+'.');
      return n;
    }
    const s=typeof v==='string'?v.trim():'';
    if(f.required&&!s) throw fault('Renseignez le champ « '+f.label+' ».');
    if(s.length>(f.maxLength||2000)) throw fault('Le champ « '+f.label+' » est trop long.');
    return f.type==='image'?safeImage(s):s;
  });
}
async function list(db,mod,archived=false){
  if(mod.key==='products') return await db.all('SELECT * FROM products WHERE archived=$1 ORDER BY id DESC',[archived?1:0]);
  return await db.all('SELECT * FROM posts ORDER BY id DESC');
}
async function restoreProduct(db,id){
  if(!validId(id)) throw fault('Pâtisserie introuvable.',404);
  const row=await db.get('UPDATE products SET archived=0,active=0,version=version+1,updated_at=NOW() WHERE id=$1 AND archived=1 RETURNING *',[id]);
  if(!row) throw fault('Cette pâtisserie ne figure plus parmi les fiches retirées. Actualisez la liste.',409);
  return row;
}
async function shop(db){return await db.all('SELECT id,name,description,image_url,stock,price4_cents,price6_cents FROM products WHERE active=1 AND archived=0 ORDER BY id');}
async function save(db,mod,body,id){
  const vals=values(mod,body);
  const cols=mod.fields.map(f=>f.name);
  const params=cols.map((_,i)=>'$'+(i+1));
  if(!id) return await db.get('INSERT INTO '+mod.key+'('+cols.join(',')+') VALUES('+params.join(',')+') RETURNING *',vals);
  if(!validId(id)) throw fault('Fiche introuvable.',404);
  vals.push(Number(id));
  let condition='id=$'+vals.length;
  const assignments=cols.map((c,i)=>c+'='+params[i]);
  if(mod.key==='products'){
    condition+=' AND archived=0';
    assignments.push('version=version+1');
    if(body.version!=null){vals.push(Number(body.version));condition+=' AND version=$'+vals.length;}
  }
  const row=await db.get('UPDATE '+mod.key+' SET '+assignments.join(',')+',updated_at=NOW() WHERE '+condition+' RETURNING *',vals);
  if(!row) throw fault('Cette fiche a changé ou a été retirée. Fermez le formulaire et actualisez la liste.',409);
  return row;
}
async function remove(db,mod,id){
  if(!validId(id)) throw fault('Fiche introuvable.',404);
  const sql=mod.key==='products'?'UPDATE products SET archived=1,active=0,version=version+1,updated_at=NOW() WHERE id=$1 AND archived=0 RETURNING id':'DELETE FROM posts WHERE id=$1 RETURNING id';
  if(!await db.get(sql,[id])) throw fault('Cette fiche a déjà été retirée.',404);
}
module.exports={modules,fault,validId,safeImage,list,shop,save,remove,restoreProduct};
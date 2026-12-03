const {workshops,registrations,fail,idOf}=require('./program');
const {book,cancel,nickname}=require('./seats');
const field=(name,label,type,description,placeholder,extra={})=>({name,label,type,description,placeholder,...extra});
const photo=field('image_url','Photographie','image','Image facultative. Privilégiez un cadrage horizontal de 1 200 × 900 pixels.','Adresse HTTPS de l’image');
const text=(name,label,description,placeholder,maxLength=160,required=true)=>field(name,label,'text',description,placeholder,{maxLength,required});
const levels=['Initiation','Intermédiaire','Avancé'];
const motifs=['damier','eventail','frise','rosace'];
function modules(ws){return [{key:'workshops',singular:'workshop',label:'Séances',unit:'séance',icon:'calendar',fields:[text('title','Nom de l’atelier','Nom affiché dans le programme.','Sous-verre damier',100),field('description','Geste proposé','textarea','Présentez en quelques phrases l’objet à composer.','Assemblez les triangles de grès…',{maxLength:2000}),field('session_date','Date','date','Jour de la séance dans le programme de démonstration.','2026-10-03',{required:true}),text('start_time','Heure','Heure locale de début, sur 24 heures.','10:00',5),field('level','Niveau','select','Indiquez à qui s’adresse cet atelier.','Initiation',{required:true,options:levels}),field('motif','Motif de la planche','select','Ce dessin représente les neuf places de la séance.','Damier',{required:true,options:motifs,optionLabels:{damier:'Damier',eventail:'Éventail',frise:'Chevrons',rosace:'Rosace'}}),photo]}, {key:'registrations',singular:'registration',label:'Registre des inscrits',unit:'inscription',icon:'users',fields:[field('workshop_id','Séance','select','Choisissez la séance à la création. Pour changer de séance, annulez puis réinscrivez la personne.','Choisir une séance',{required:true,options:ws.map(w=>String(w.id)),optionLabels:Object.fromEntries(ws.map(w=>[w.id,w.title])),fixedOnEdit:true}),text('pseudonym','Pseudonyme','Seul ce nom figure sur la liste de présence.','Galet bleu',32),{...photo,description:'Image facultative du motif pour le personnel uniquement, sans portrait. Format conseillé : 800 × 600 pixels.'}]},{key:'posts',singular:'post',label:'Notes d’atelier',unit:'note',icon:'edit',fields:[text('title','Titre','Titre de la note dans la bibliothèque du personnel.','Préparer le damier',200),field('content','Texte','textarea','Consigne conservée dans la bibliothèque interne.','Disposez les pièces à sec…',{maxLength:16000}),text('category','Catégorie','Classement de cette note.','Préparation',60,false),photo,field('published','Note finalisée','boolean','Cochez pour distinguer une note finalisée d’un brouillon. Les notes restent internes.','',{default:false})]}];}
function imageUrl(raw){const s=String(raw||'').trim();
if(s&&(!/^https:\/\/[^\s<>]+$/i.test(s)||s.length>2048)) fail(400,'Indiquez une adresse d’image HTTPS valide.');
return s;
}
function values(mod,body){const out={};
for(const f of mod.fields){const raw=body[f.name];
if(f.type==='boolean'){out[f.name]=[true,1,'1','true','on'].includes(raw)?1:0;
continue;
}
const v=String(raw??'').trim();
if(f.required&&!v) fail(400,'Renseignez le champ « '+f.label+' ».');
if(f.maxLength&&[...v].length>f.maxLength) fail(400,'Raccourcissez le champ « '+f.label+' » ('+f.maxLength+' caractères maximum).');
if(f.type==='select'&&!f.options.includes(v)) fail(400,'Choisissez une valeur de la liste « '+f.label+' ».');
if(f.type==='date'&&(!/^\d{4}-\d{2}-\d{2}$/.test(v)||!Number.isFinite(Date.parse(v+'T12:00:00Z'))||new Date(v+'T12:00:00Z').toISOString().slice(0,10)!==v)) fail(400,'Choisissez une date valide.');
if(f.name==='start_time'&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(v)) fail(400,'Indiquez une heure entre 00:00 et 23:59.');
out[f.name]=f.type==='image'?imageUrl(v):v;
}
return out;
}
async function list(db,key){if(key==='workshops') return await workshops(db);
if(key==='registrations') return await registrations(db);
return await db.all('SELECT * FROM posts ORDER BY created_at DESC,id DESC');
}
async function save(services,mod,body,id){const db=services.db;
const v=values(mod,body);
if(mod.key==='registrations'){
let row;
if(id) row=await db.get('UPDATE registrations SET pseudonym=$1,image_url=$2,updated_at=NOW() WHERE id=$3 AND workshop_id=$4 AND cancelled_at IS NULL RETURNING id',[nickname(v.pseudonym),v.image_url,id,idOf(v.workshop_id)]);
else row=await book(services,v.workshop_id,v.pseudonym,body.request_key||services.crypto.randomUUID(),v.image_url);
if(!row) fail(404,'Cette inscription a changé. Rechargez le registre.');
return await db.get('SELECT id,workshop_id,pseudonym,reference,image_url,created_at,updated_at FROM registrations WHERE id=$1',[row.id]);
}
const keys=mod.fields.map(f=>f.name);
const args=keys.map(k=>v[k]);
const sql=id?'UPDATE '+mod.key+' SET '+keys.map((k,i)=>k+'=$'+(i+1)).join(',')+',updated_at=NOW() WHERE id=$'+(keys.length+1)+' RETURNING *':'INSERT INTO '+mod.key+' ('+keys.join(',')+') VALUES ('+keys.map((k,i)=>'$'+(i+1)).join(',')+') RETURNING *';
const row=await db.get(sql,id?[...args,id]:args);
if(!row) fail(404,'Cet élément est introuvable.');
return row;
}
async function remove(db,key,id){if(key==='registrations') return await cancel(db,id);
const condition=key==='workshops'?' AND NOT EXISTS (SELECT 1 FROM registrations WHERE workshop_id=$1)':'';
const row=await db.get('DELETE FROM '+key+' WHERE id=$1'+condition+' RETURNING id',[id]);
if(!row){if(key==='workshops'&&await db.get('SELECT id FROM workshops WHERE id=$1',[id])) fail(409,'Cette séance contient des inscriptions actives ou annulées. Elle doit être conservée pour préserver le registre et les reçus.');
fail(404,'Cet élément a déjà été supprimé.');
}
return row;
}
module.exports={modules,list,save,remove,imageUrl};
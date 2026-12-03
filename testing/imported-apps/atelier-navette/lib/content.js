const field=(name,type,label,description,placeholder,extra={})=>({name,type,label,description,placeholder,...extra});
const title=field('title','text','Intitulé','Nom lu dans le calendrier ou le carnet du personnel.','Premiers fils de toile',{required:true,maxLength:160});
const image=field('image_url','image','Illustration','Échantillon illustré. Préférez une image horizontale de 1 200 × 900 pixels.','Adresse HTTPS de l’image');
const modules=[{key:'workshops',label:'Ateliers',singular:'Atelier',icon:'calendar',fields:[title,field('description','textarea','Présentation','Quelques phrases sur le geste appris, affichées avant la réservation.','Faites passer la navette entre les fils de chaîne.',{maxLength:2400}),field('day','date','Date','Jour de la séance selon le calendrier de Paris.','',{required:true}),field('start_time','text','Début','Heure de début à Paris, au format 24 heures.','10:00',{required:true,maxLength:5}),field('end_time','text','Fin','Heure de fin, après le début et le même jour.','12:00',{required:true,maxLength:5}),image,field('published','boolean','Ouvrir au public','Coché : la séance peut figurer parmi les trois prochaines. Décoché : elle reste privée.','',{default:true})]},{key:'posts',label:'Carnet pédagogique',singular:'Fiche',icon:'edit',fields:[title,field('category','text','Rubrique','Classe les fiches de travail du personnel.','Geste',{maxLength:60}),field('content','textarea','Texte de la fiche','Consignes et repères pour préparer la séance. Le carnet reste interne.','Préparez deux navettes de couleurs différentes.',{maxLength:16000}),image,field('published','boolean','Fiche prête','Coché : la fiche est prête à utiliser. Décoché : elle reste en préparation. Aucun blog public.','',{default:false})]}];
function invalid(text,status=400){const error=new Error(text);error.status=status;throw error;}
function valuesFor(m,data){
  const record={};
  for(const f of m.fields){
    if(f.type==='boolean'){
      record[f.name]=[true,1,'1','true','on'].includes(data[f.name])?1:0;
      continue;
    }
    const v=typeof data[f.name]==='string'?data[f.name].trim():'';
    if(f.required&&!v) invalid('Renseignez le champ « '+f.label+' ».');
    if(v.length>(f.maxLength||3000)) invalid('Raccourcissez le champ « '+f.label+' ».');
    if(f.type==='image'&&v&&!/^https:\/\/[^\s]+$/i.test(v)) invalid('Utilisez une adresse d’image HTTPS ou importez un fichier.');
    record[f.name]=v;
  }
  if(m.key==='workshops'){
    const d=new Date(record.day+'T12:00:00Z');
    if(!/^\d{4}-\d{2}-\d{2}$/.test(record.day)||!Number.isFinite(d.valueOf())||d.toISOString().slice(0,10)!==record.day) invalid('Choisissez une date valide.');
    const time=/^([01]\d|2[0-3]):[0-5]\d$/;
    if(!time.test(record.start_time)||!time.test(record.end_time)||record.end_time<=record.start_time) invalid('Indiquez deux heures au format 14:30. La fin doit suivre le début.');
  }
  return record;
}
function projection(m){return ['id',...m.fields.map(f=>f.type==='date'?`to_char(${f.name},'YYYY-MM-DD') AS ${f.name}`:['start_time','end_time'].includes(f.name)?`to_char(${f.name},'HH24:MI') AS ${f.name}`:f.name),'created_at','updated_at'].join(',');}
async function list(db,m){
  const counts=m.key==='workshops'?',jsonb_array_length(confirmed) AS booked,jsonb_array_length(waiting) AS queued':'';
  return await db.all(`SELECT ${projection(m)}${counts} FROM ${m.key} ORDER BY ${m.key==='workshops'?'day DESC,start_time,id':'id DESC'}`);
}
async function save(db,m,data,id){
  const record=valuesFor(m,data);
  const keys=Object.keys(record);
  const values=Object.values(record);
  const slots=keys.map((_,i)=>'$'+(i+1));
  if(id===undefined) return await db.get(`INSERT INTO ${m.key} (${keys.join(',')}) VALUES (${slots.join(',')}) RETURNING ${projection(m)}`,values);
  let guard='';
  if(m.key==='workshops') guard=` AND (jsonb_array_length(confirmed)=0 OR (day=$${keys.indexOf('day')+1}::date AND start_time=$${keys.indexOf('start_time')+1}::time AND end_time=$${keys.indexOf('end_time')+1}::time AND published=$${keys.indexOf('published')+1}))`;
  const row=await db.get(`UPDATE ${m.key} SET ${keys.map((k,i)=>k+'='+slots[i]).join(',')},updated_at=NOW()${m.key==='workshops'?',revision=revision+1':''} WHERE id=$${keys.length+1}${guard} RETURNING ${projection(m)}`,[...values,id]);
  if(!row) invalid('Élément introuvable, ou séance déjà réservée : conservez sa date, ses heures et sa visibilité.',409);
  return row;
}
async function remove(db,m,id){
  const guard=m.key==='workshops'?' AND jsonb_array_length(confirmed)=0 AND jsonb_array_length(waiting)=0':'';
  const row=await db.get(`DELETE FROM ${m.key} WHERE id=$1${guard} RETURNING id`,[id]);
  if(!row) invalid('Suppression impossible : cet élément a disparu ou la séance contient encore des réservations. Consultez le registre.',409);
}
async function submissions(db,limit=100){
  return await db.all("SELECT w.id AS workshop_id,w.title,e->>'alias' AS alias,e->>'ref' AS reference,e->>'at' AS created_at,CASE WHEN w.confirmed @> jsonb_build_array(e) THEN 'Confirmée' ELSE 'En attente' END AS status FROM workshops w CROSS JOIN LATERAL jsonb_array_elements(w.confirmed||w.waiting) AS entry(e) ORDER BY e->>'at' DESC LIMIT $1",[limit]);
}
async function stats(services){
  const row=await services.db.get("SELECT (SELECT count(*)::int FROM workshops) AS workshops,(SELECT count(*)::int FROM posts) AS posts,count(*)::int AS visits,count(*) FILTER (WHERE created_at>NOW()-INTERVAL '7 days')::int AS recent FROM site_visits");
  const count=async fn=>{try{return await fn();}catch{return null;}};
  return {workshops:row.workshops,posts:row.posts,totalVisits:row.visits,recentVisits:row.recent,userCount:await count(()=>services.auth.getUserCount()),pushSubscriberCount:await count(()=>services.push.getSubscriptionCount())};
}
module.exports={modules,list,save,remove,submissions,stats};
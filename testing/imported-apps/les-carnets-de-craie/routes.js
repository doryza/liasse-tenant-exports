module.exports=function(services){
 const router=require('express').Router();
 const db=services.db;
 const C=require('./lib/carnets');
 const S=require('./lib/settings');
 const {modules,settingsFields}=require('./lib/modules');
 let configured;
 const formatDate=v=>v?new Intl.DateTimeFormat('fr-FR',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(v)):'';
 function safe(fn){
  return async function(req,res,next){
   try{await fn(req,res,next);}catch(e){
    const status=[400,401,403,404,409,413,429,503].includes(e.status)?e.status:500;
    const message=status===500?'Impossible de terminer cette opération. Réessayez dans un instant.':e.message;
    if(req.path.startsWith('/api/')) return res.status(status).json({error:message});
    if(res.locals.t) return res.status(status).render('indisponible',{pageTitle:res.locals.t.unavailable,problem:message});
    res.status(503).type('text/plain').send('La revue est momentanément indisponible. Rechargez la page dans un instant.');
   }
  };
 }
 function admin(req,res,next){
  if(services.admin.isAdmin(req)) return next();
  if(req.path.startsWith('/api/')||req.originalUrl.includes('/api/admin/')) return res.status(403).json({error:'Accès réservé au propriétaire.'});
  return res.redirect(req.tenantPath('/admin/login'));
 }
 router.use(function(req,res,next){
  res.set('Cache-Control','private, no-store, max-age=0');
  res.set('X-Content-Type-Options','nosniff');
  res.vary('Authorization');
  res.vary('Cookie');
  if(!['GET','HEAD','OPTIONS'].includes(req.method)){
   if(req.get('Sec-Fetch-Site')==='cross-site'||(req.get('origin')&&req.get('origin').split('://')[1]!==req.get('host'))) return res.status(403).json({error:'Ouvrez le formulaire depuis la revue.'});
   if(!req.is('application/json')) return res.status(415).json({error:'Le formulaire doit être envoyé au format JSON.'});
  }
  next();
 });
 router.use('/api/admin',admin);
 router.use('/admin',admin);
 router.use(safe(async function(req,res,next){
  if(!configured) configured=S.configure(db,services.config||{}).catch(e=>{configured=null;throw e;});
  await configured;
  if(req.method==='GET'&&(req.path==='/'||req.path==='/archives'||/^\/article\/[^/.]+$/.test(req.path))){
   try{await db.run('INSERT INTO site_visits(path) VALUES($1)',[req.path.startsWith('/article/')?'/article':req.path]);}catch{}
  }
  if((req.method==='GET'||req.method==='HEAD')&&!req.path.startsWith('/api/')){
   const settings=await S.read(db);
   Object.assign(res.locals,{settings,t:S.dictionary(settings),lang:'fr',user:req.user||null,active:'',pageTitle:'',preview:false,privatePage:false,owner:services.admin.isAdmin(req),formatDate,modules,adminUser:services.config.ownerName||'Rédaction'});
  }
  next();
 }));
 const optional=services.auth.optionalAuth;
 router.get('/',optional,safe(async(req,res)=>{
  const items=await db.all(C.base+' WHERE p.published=1'+C.order+' LIMIT 4');
  res.render('index',{items,active:'lecture'});
 }));
 router.get('/archives',optional,safe(async(req,res)=>{
  const result=await C.archives(db,String(req.query.q||'').trim().slice(0,240),req.query.page);
  res.render('archives',{...result,active:'archives',pageTitle:res.locals.t.archive_title});
 }));
 router.get('/article/:slug',optional,safe(async(req,res)=>{
  const p=await db.get(C.base+' WHERE p.slug=$1 AND p.published=1',[req.params.slug]);
  if(!p) return res.status(404).render('indisponible',{pageTitle:res.locals.t.unavailable,problem:''});
  const nextStory=await db.get('SELECT id,title,slug FROM posts WHERE published=1 AND id<>$1 ORDER BY CASE WHEN published_at<$2 OR (published_at=$2 AND id<$1) THEN 0 ELSE 1 END,published_at DESC,id DESC LIMIT 1',[p.id,p.published_at]);
  res.render('article',{p,nextStory,active:'lecture',pageTitle:p.title});
 }));
 async function mayEdit(req){
  if(services.admin.isAdmin(req)) return true;
  if(!req.user||req.user.id==null) return false;
  const row=await db.get("SELECT value FROM admin_settings WHERE key='editor_ids'");
  return String(row?.value||'').split(/[\s,;]+/).includes(String(req.user.id));
 }
 const gate=safe(async(req,res,next)=>{
  res.set('X-Robots-Tag','noindex, noarchive');
  res.locals.privatePage=true;
  if(await mayEdit(req)) return next();
  if(req.get('X-Redaction-Page')) return res.status(req.user?403:401).json({error:req.user?res.locals.t.denied:res.locals.t.session_end,account:req.user?String(req.user.id):''});
  res.render('entree',{pageTitle:res.locals.t.entry,target:req.path.replace(/^\//,'')||'redaction',denied:!!req.user,account:req.user?String(req.user.id):''});
 });
 router.get('/redaction/connexion',optional,safe(async(req,res)=>{
  res.set('X-Robots-Tag','noindex, noarchive');
  if(await mayEdit(req)) return res.redirect(req.tenantPath('/redaction'));
  res.render('entree',{privatePage:true,pageTitle:res.locals.t.entry,target:'redaction',denied:!!req.user,account:req.user?String(req.user.id):''});
 }));
 router.get('/redaction',optional,gate,safe(async(req,res)=>{
  const items=await db.all('SELECT id,title,slug,published,revision,updated_at FROM posts ORDER BY updated_at DESC,id DESC');
  const publishedItem=items.find(p=>p.published&&String(p.id)===String(req.query.publie||''));
  res.render('registre',{items,publishedItem,notice:req.query.retrait==='1'?res.locals.t.withdrawn:'',pageTitle:res.locals.t.register});
 }));
 function id(value){
  if(!/^\d{1,10}$/.test(String(value))||Number(value)<1||Number(value)>2147483647) C.fail('Carnet introuvable.',404);
  return Number(value);
 }
 async function draft(value){
  const p=await db.get(C.base+' WHERE p.id=$1 AND p.published=0',[id(value)]);
  if(!p) C.fail('Ce carnet n’est plus disponible dans les brouillons.',404);
  return p;
 }
 router.get('/redaction/brouillon/:id',optional,gate,safe(async(req,res)=>{
  const p=req.params.id==='nouveau'?{id:null,title:'',category:'',intro:'',content:'',image_url:'',plate_id:null,caption:'',alt_text:'',detail:'',crop_x:50,crop_y:50,crop_size:16,art:'',revision:0}:await draft(req.params.id);
  res.render('brouillon',{p,plates:await C.library(db),pageTitle:p.id?res.locals.t.edit_draft:res.locals.t.new_draft});
 }));
 router.get('/redaction/apercu/:id',optional,gate,safe(async(req,res)=>{
  const p=await draft(req.params.id);
  res.render('article',{p,nextStory:null,preview:true,active:'lecture',pageTitle:res.locals.t.proof});
 }));
 router.use('/api/redaction',function(req,res,next){
  if(services.admin.isAdmin(req)) return next();
  return services.auth.requireAuth(req,res,next);
 },safe(async(req,res,next)=>{
  if(!await mayEdit(req)) return res.status(403).json({error:'Ce compte n’a pas accès à la rédaction.'});
  next();
 }));
 router.post('/api/redaction/brouillons',safe(async(req,res)=>{
  const row=await C.savePost(services,req.body,null,true);
  res.status(201).json({id:row.id,revision:row.revision});
 }));
 router.put('/api/redaction/brouillons/:id',safe(async(req,res)=>{
  const row=await C.savePost(services,req.body,await draft(req.params.id),true);
  res.json({id:row.id,revision:row.revision});
 }));
 router.post('/api/redaction/publier/:id',safe(async(req,res)=>{
  const p=await draft(req.params.id);
  C.validatePublished(p);
  const row=await db.get('UPDATE posts SET published=1,published_at=NOW(),updated_at=NOW(),revision=revision+1 WHERE id=$1 AND revision=$2 AND published=0 RETURNING id,slug',[p.id,Number(req.body.revision)||0]);
  if(!row) C.fail('Ce brouillon a changé. Rechargez son aperçu avant de publier.',409);
  res.json(row);
 }));
 router.post('/api/redaction/retirer/:id',safe(async(req,res)=>{
  const row=await db.get('UPDATE posts SET published=0,updated_at=NOW(),revision=revision+1 WHERE id=$1 AND published=1 AND revision=$2 RETURNING id',[id(req.params.id),Number(req.body.revision)||0]);
  if(!row) C.fail('Le registre a changé. Rechargez-le avant de retirer le récit.',409);
  res.json(row);
 }));
 async function stats(){
  const visits=await db.get("SELECT COUNT(*) AS total,COUNT(*) FILTER(WHERE created_at>NOW()-INTERVAL '7 days') AS recent FROM site_visits");
  const counts=await db.get('SELECT (SELECT count(*) FROM posts) AS posts,(SELECT count(*) FROM planches) AS planches,(SELECT count(*) FROM posts WHERE published=0) AS drafts');
  const [users,push]=await Promise.allSettled([Promise.resolve().then(()=>services.auth.getUserCount()),Promise.resolve().then(()=>services.push.getSubscriptionCount())]);
  return {userCount:users.status==='fulfilled'?Number(users.value):null,pushSubscriberCount:push.status==='fulfilled'?Number(push.value):null,totalVisits:Number(visits.total),recentVisits:Number(visits.recent),posts:Number(counts.posts),planches:Number(counts.planches),drafts:Number(counts.drafts)};
 }
 router.get('/admin',safe(async(req,res)=>{
  if(!services.admin.isAdmin(req)) return res.redirect(req.tenantPath('/admin/login'));
  const recent=await db.all('SELECT id,title,published,updated_at FROM posts ORDER BY updated_at DESC LIMIT 5');
  res.render('admin',{stats:await stats(),recent,section:'dashboard'});
 }));
 router.get('/api/admin/stats',safe(async(req,res)=>res.json(await stats())));
 router.get('/api/admin/modules',(req,res)=>res.json({modules,settingsFields}));
 router.get('/api/admin/settings',safe(async(req,res)=>res.json(await S.read(db))));
 router.get('/admin/settings',(req,res)=>res.render('admin-settings',{section:'settings',settingsFields}));
 router.put('/api/admin/settings',safe(async(req,res)=>{
  const {key,value}=req.body;
  if(typeof key!=='string'||!/^[a-zA-Z0-9_:-]{1,96}$/.test(key)||typeof value!=='string'||value.length>12000||['__proto__','constructor','prototype','seed_carnets_v1'].includes(key)) C.fail('Réglage non valide.');
  if(key==='editor_ids'&&value&&!/^[a-zA-Z0-9_,;\s-]+$/.test(value)) C.fail('Séparez les identifiants par des virgules.');
  if(key.endsWith('_url')) C.imageUrl(value);
  await db.run('INSERT INTO admin_settings(key,value) VALUES($1,$2) ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value,updated_at=NOW()',[key,value.trim()]);
  res.json({success:true});
 }));
 for(const m of modules){
  const list=async()=>m.key==='planches'?await C.library(db):await db.all('SELECT * FROM posts ORDER BY updated_at DESC,id DESC');
  router.get('/admin/'+m.key,safe(async(req,res)=>{
   const plateChoices=m.key==='posts'?await db.all('SELECT id,name FROM planches ORDER BY name,id'):[];
   res.render('admin-'+m.key,{items:await list(),moduleDef:m,section:m.key,plateChoices});
  }));
  router.get('/api/admin/'+m.key,safe(async(req,res)=>res.json({[m.key]:await list()})));
  const write=safe(async(req,res)=>{
   const prior=req.params.id?await db.get('SELECT * FROM '+m.key+' WHERE id=$1',[id(req.params.id)]):null;
   if(req.params.id&&!prior) C.fail('Cette entrée n’existe plus.',404);
   const r=m.key==='posts'?await C.savePost(services,req.body,prior,false):await C.savePlate(db,req.body,prior);
   res.status(prior?200:201).json({[m.key==='posts'?'post':'planche']:r});
  });
  router.post('/api/admin/'+m.key,write);
  router.put('/api/admin/'+m.key+'/:id',write);
  router.delete('/api/admin/'+m.key+'/:id',safe(async(req,res)=>{
   const value=id(req.params.id);
   if(m.key==='planches'&&await db.get('SELECT id FROM posts WHERE plate_id=$1 LIMIT 1',[value])) C.fail('Cette planche illustre encore un carnet. Remplacez-la dans cet article avant de la supprimer.',409);
   if(!await db.get('DELETE FROM '+m.key+' WHERE id=$1 RETURNING id',[value])) C.fail('Cette entrée n’existe plus.',404);
   res.json({success:true});
  }));
 }
 router.post('/api/admin/upload',safe(async(req,res)=>{
  const data=req.body.data;
  if(typeof data!=='string'||data.length>4200000||!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(data)) C.fail('Choisissez une image JPEG, PNG ou WebP de moins de 3 Mo.');
  if(!services.media?.uploader?.upload) C.fail('L’hébergement est indisponible. Vous pouvez saisir l’adresse HTTPS du dessin.',503);
  try{
   const r=await services.media.uploader.upload(data,{folder:'planches',allowed_formats:['jpg','jpeg','png','webp']});
   res.json({imageUrl:C.imageUrl(r.secure_url)});
  }catch{C.fail('L’image n’a pas été hébergée. Réessayez avec une image plus petite.',503);}
 }));
 router.post('/api/admin/generate-image',safe(async(req,res)=>{
  const prompt=String(req.body.prompt||'').trim();
  if(prompt.length<8||prompt.length>1600) C.fail('Décrivez le motif en 8 à 1 600 caractères.');
  try{
   const url=await services.ai.generateImage(prompt+'. Planche d’observation à l’encre et aux lavis sourds sur fond ivoire uni, sans texte ni cadre.',{aspectRatio:'3:2'});
   res.json({imageUrl:C.imageUrl(url)});
  }catch{C.fail('Le dessin n’a pas pu être généré. Réessayez ou importez une image.',503);}
 }));
 router.use((req,res)=>req.path.startsWith('/api/')?res.status(404).json({error:'Cette adresse n’existe pas.'}):res.redirect(req.tenantPath('/')));

// ========== ADMIN BACKEND PAGE ROUTES (auto-injected fallback) ==========
function requireAdmin(req, res, next) {
  if (req.query.admin_token) {
    try {
      var jwt = require('jsonwebtoken');
      var payload = jwt.verify(req.query.admin_token, services.jwtSecret);
      if (payload.admin === true && payload.slug === 'les-carnets-de-craie') {
        // Set self-verifying JWT cookie — works across all replicas without Redis
        try {
          var adminJwt = jwt.sign({ admin: true, slug: 'les-carnets-de-craie', userId: payload.userId || 0 }, services.jwtSecret, { expiresIn: '24h' });
          res.cookie('pwa_admin_les-carnets-de-craie', adminJwt, {
            httpOnly: true, secure: req.secure || req.headers['x-forwarded-proto'] === 'https',
            sameSite: 'lax', maxAge: 24 * 60 * 60 * 1000, path: '/'
          });
        } catch (cookieErr) { /* non-fatal */ }
        return res.redirect(req.tenantPath(req.path));
      }
    } catch (e) { /* invalid token */ }
  }
  if (services.admin && services.admin.isAdmin(req)) {
    req.adminUser = { role: 'owner' };
    return next();
  }
  return res.redirect(req.tenantPath('/admin/login'));
}

router.get('/admin', requireAdmin, async function(req, res) {
  try {
    var stats = {};
    try {
      var modules = await services.db.all("SELECT table_name FROM information_schema.tables WHERE table_schema = current_schema() AND table_type = 'BASE TABLE' AND table_name NOT IN ('admin_users','admin_invites','admin_webauthn_credentials','admin_settings','site_visits','users','push_subscriptions','webauthn_credentials','user_positions')");
      for (var m of modules) {
        try { var c = await services.db.get('SELECT COUNT(*) as c FROM ' + m.table_name); stats[m.table_name] = parseInt(c.c); } catch(e) {}
      }
    } catch(e) {}
    res.render('admin', { adminUser: req.adminUser, stats: stats });
  } catch(e) { res.render('admin', { adminUser: req.adminUser, stats: {} }); }
});
router.get('/admin/:module', requireAdmin, async function(req, res) {
  var mod = req.params.module;
  if (mod === 'login' || mod === 'logout' || mod === 'team' || mod === 'invite' || mod === 'activate') return;
  try { res.render('admin-' + mod, { adminUser: req.adminUser }); }
  catch(e) { res.status(404).send('Page not found'); }
});
// ========== END ADMIN BACKEND PAGE ROUTES ==========

 return router;
};
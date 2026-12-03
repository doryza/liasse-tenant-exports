const copy=require('./lib/copy');
const loom=require('./lib/registry');
const content=require('./lib/content');
module.exports=function(services){
  const express=require('express');
  const router=express.Router();
  const db=services.db;
  const limits=new Map();
  let configReady;
  function privateHeaders(res){res.set('Cache-Control','private, no-store, max-age=0');res.set('Referrer-Policy','no-referrer');}
  function errorPage(req,res,e){
    const status=e.status>=400&&e.status<600?e.status:503;
    const message=e.status&&status<500?e.message:'La demande n’a pas abouti. Réessayez dans un instant.';
    if(req.path.startsWith('/api/')) return res.status(status).json({error:message});
    return res.status(status).render('incident',{errorText:message,pageTitle:'Page indisponible'});
  }
  const run=fn=>async(req,res,next)=>{try{await fn(req,res,next);}catch(e){errorPage(req,res,e);}};
  async function configSeeds(){
    const c=services.config||{};
    const values={business_name:c.businessName||c.displayName||copy.defaults.business_name,contact_email:c.contactEmail,contact_phone:c.contactPhone,business_address:c.businessAddress};
    for(const [key,value] of Object.entries(values)) if(value) await db.run('INSERT INTO admin_settings (key,value) VALUES ($1,$2) ON CONFLICT (key) DO NOTHING',[key,value]);
  }
  async function getSettings(){
    if(!configReady) configReady=configSeeds().catch(e=>{configReady=null;throw e;});
    await configReady;
    return Object.assign({},copy.defaults,Object.fromEntries((await db.all('SELECT key,value FROM admin_settings')).map(x=>[x.key,x.value])));
  }
  router.use((req,res,next)=>{
    privateHeaders(res);
    res.locals.tenantRoot=req.tenantPath('/').replace(/\/?$/,'/');
    res.locals.pageUrl=req.tenantPath(req.url);
    res.locals.settings=copy.defaults;
    res.locals.t=copy.translate({});
    Object.assign(res.locals,{lang:'fr',pageTitle:'Atelier Navette',privatePage:false,datePart:copy.datePart,hours:copy.hours,freeKey:copy.freeKey,stamp:loom.stamp,modules:content.modules,adminUser:'Personnel',pathKey:'accueil'});
    if(!['GET','HEAD','OPTIONS'].includes(req.method)){
      const origin=req.get('origin');
      try{if(req.get('sec-fetch-site')==='cross-site'||(origin&&new URL(origin).host!==req.get('host'))) return errorPage(req,res,loom.refusal('Rouvrez cette page depuis le site de l’atelier.',403));}catch{return errorPage(req,res,loom.refusal('Origine de la demande non reconnue.',403));}
    }
    next();
  });
  router.use('/api/admin',(req,res,next)=>services.admin.isAdmin(req)?next():res.status(403).json({error:'Accès réservé au personnel autorisé.'}));
  router.use(express.json({limit:'4mb'}));
  router.use(express.urlencoded({extended:false,limit:'16kb'}));
  router.use(async(req,res,next)=>{
    if(req.method==='GET'&&(req.path==='/'||/^\/reservation\/\d+$/.test(req.path))){
      try{await db.run('INSERT INTO site_visits (path) VALUES ($1)',[req.path]);}catch{}
    }
    next();
  });
  const context=run(async(req,res,next)=>{
    const settings=await getSettings();
    Object.assign(res.locals,{settings,t:copy.translate(settings),user:req.user||null});
    next();
  });
  function adminGate(req,res,next){
    if(!services.admin.isAdmin(req)) return res.redirect(req.tenantPath('/admin/login'));
    res.locals.privatePage=true;
    next();
  }
  function staffGate(req,res,next){
    if(!services.admin.isAdmin(req)) return res.redirect(req.tenantPath('/personnel/connexion'));
    res.locals.privatePage=true;
    next();
  }
  function allowBooking(req){
    const now=Date.now();
    if(limits.size>2000) for(const [key,val] of limits) if(val.until<now) limits.delete(key);
    const key=String(req.ip||'navigateur');
    let slot=limits.get(key);
    if(!slot||slot.until<now){slot={count:0,until:now+300000};limits.set(key,slot);}
    if(++slot.count>35) throw loom.refusal('Trop de tentatives rapprochées. Patientez cinq minutes puis réessayez.',429);
  }
  router.get('/',services.auth.optionalAuth,context,run(async(req,res)=>{
    res.render('index',{sessions:await loom.calendar(db),pageTitle:res.locals.settings.business_name});
  }));
  router.get('/api/disponibilites',run(async(req,res)=>{
    const rows=await loom.calendar(db);
    res.json({sessions:rows.map(({id,free,day,title,start_time,end_time})=>({id,free,day,title,start_time,end_time}))});
  }));
  async function bookingPage(req,res,status=200,note='',saved=null){
    const item=await loom.session(db,req.params.id,!saved);
    if(!item) return res.status(404).render('incident',{pageTitle:'Séance indisponible',errorText:res.locals.t.not_found});
    const input=req.body||{};
    const ticket=!saved&&typeof input.ticket==='string'&&/^[a-f\d-]{36}$/i.test(input.ticket)?input.ticket:services.crypto.randomUUID();
    res.status(status).render('reservation',{item,ticket,alias:typeof input.alias==='string'?input.alias.slice(0,40):'',note,receipt:saved,pageTitle:saved?res.locals.t.personal:item.title,pathKey:'reservation'});
  }
  router.get('/reservation/:id',services.auth.optionalAuth,context,run(async(req,res)=>{await bookingPage(req,res);}));
  router.post('/reservation/:id',services.auth.optionalAuth,context,run(async(req,res)=>{
    try{
      allowBooking(req);
      const {receipt}=await loom.reserve(services,req.params.id,req.body||{});
      await bookingPage(req,res,200,'',receipt);
    }catch(e){
      if([400,409,429].includes(e.status)) return await bookingPage(req,res,e.status,e.message);
      throw e;
    }
  }));
  router.get('/personnel/connexion',services.auth.optionalAuth,context,(req,res)=>{
    if(services.admin.isAdmin(req)) return res.redirect(req.tenantPath('/personnel'));
    res.render('access',{pageTitle:res.locals.t.staff,pathKey:'acces'});
  });
  async function registerPage(req,res,id,message='',review=null,status=200){
    const sessions=await db.all(`SELECT ${loom.columns} FROM workshops ORDER BY CASE WHEN ((day+start_time) AT TIME ZONE 'Europe/Paris')>=NOW() THEN 0 ELSE 1 END,day,start_time,id`);
    const selection=id?loom.cleanId(id):sessions[0]?.id;
    const item=selection?loom.privateList(await loom.session(db,selection,false,true)):null;
    if(id&&!item) message='Cette séance n’existe plus. Choisissez une autre séance.';
    res.status(status).render('personnel',{sessions,item,message,review,pageTitle:res.locals.t.register,pathKey:'personnel'});
  }
  router.get('/personnel',staffGate,context,run(async(req,res)=>{await registerPage(req,res,req.query.seance);}));
  router.post('/personnel/apercu',staffGate,context,run(async(req,res)=>{
    const {id,ref}=req.body||{};
    try{
      const s=await loom.session(db,id,false,true);
      const review=loom.preview(s,ref);
      await registerPage(req,res,id,'',review);
    }catch(e){if(!e.status) throw e;await registerPage(req,res,id,e.message,null,e.status);}
  }));
  router.post('/personnel/annuler',staffGate,context,run(async(req,res)=>{
    const {id,ref,revision}=req.body||{};
    try{const message=await loom.cancel(db,id,ref,revision);await registerPage(req,res,id,message);}catch(e){if(!e.status) throw e;await registerPage(req,res,id,e.message,null,e.status);}
  }));
  router.get('/api/admin/registre/:id',run(async(req,res)=>{
    const s=loom.privateList(await loom.session(db,req.params.id,false,true));
    if(!s) throw loom.refusal('Séance introuvable.',404);
    res.json({seance:s});
  }));
  router.post('/api/admin/registre/:id/apercu',run(async(req,res)=>{res.json(loom.preview(await loom.session(db,req.params.id,false,true),req.body?.ref));}));
  router.post('/api/admin/registre/:id/annuler',run(async(req,res)=>{res.json({message:await loom.cancel(db,req.params.id,req.body?.ref,req.body?.revision)});}));
  router.get('/admin',adminGate,context,run(async(req,res)=>{
    if(!services.admin.isAdmin(req)) return res.redirect(req.tenantPath('/admin/login'));
    res.render('admin',{stats:await content.stats(services),recent:await content.submissions(db,6),active:'dashboard',pageTitle:'Tableau de bord'});
  }));
  router.get('/api/admin/stats',run(async(req,res)=>{res.json(await content.stats(services));}));
  router.get('/api/admin/submissions',run(async(req,res)=>{res.json({submissions:await content.submissions(db)});}));
  router.get('/api/admin/modules',(req,res)=>res.json({modules:content.modules,settingsFields:[]}));
  for(const m of content.modules){
    const api='/api/admin/'+m.key;
    const singular=m.key==='posts'?'post':'workshop';
    router.get('/admin/'+m.key,adminGate,context,run(async(req,res)=>{res.render('admin-'+m.key,{items:await content.list(db,m),moduleInfo:m,active:m.key,pageTitle:m.label,adminUser:'Personnel'});}));
    router.get(api,run(async(req,res)=>{res.json({[m.key]:await content.list(db,m)});}));
    router.post(api,run(async(req,res)=>{res.status(201).json({[singular]:await content.save(db,m,req.body||{})});}));
    router.put(api+'/:id',run(async(req,res)=>{res.json({[singular]:await content.save(db,m,req.body||{},loom.cleanId(req.params.id))});}));
    router.delete(api+'/:id',run(async(req,res)=>{await content.remove(db,m,loom.cleanId(req.params.id));res.json({success:true});}));
  }
  router.get('/admin/settings',adminGate,context,(req,res)=>res.render('admin-settings',{items:Object.entries(copy.labels).filter(([key])=>key in res.locals.settings||!['contact_email','contact_phone','business_address'].includes(key)).map(([key,label])=>({key,label,value:res.locals.settings[key]||''})),active:'settings',pageTitle:'Textes et images'}));
  router.get('/api/admin/settings',run(async(req,res)=>{res.json(await getSettings());}));
  router.put('/api/admin/settings',run(async(req,res)=>{
    const {key,value}=req.body||{};
    if(typeof key!=='string'||(!Object.hasOwn(copy.labels,key)&&!/^text_[a-z0-9_:\-]{1,64}_fr$/.test(key))||typeof value!=='string'||value.length>5000) throw loom.refusal('Le réglage ou sa valeur n’est pas valide.');
    if(key.endsWith('_url')&&value&&!/^https:\/\/[^\s]+$/i.test(value)) throw loom.refusal('Utilisez une adresse d’image HTTPS.');
    if(Object.hasOwn(copy.defaults,key)&&!value.trim()) throw loom.refusal('Ce texte ne peut pas être vide.');
    await db.run('INSERT INTO admin_settings (key,value) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value,updated_at=NOW()',[key,value.trim()]);
    res.json({key,value:value.trim()});
  }));
  router.post('/api/admin/upload',run(async(req,res)=>{
    const data=req.body?.data;
    if(typeof data!=='string'||data.length>3600000||!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(data)) throw loom.refusal('Choisissez une image JPEG, PNG ou WebP de moins de 2,5 Mo.');
    if(typeof services.media?.uploader?.upload!=='function') throw loom.refusal('Le stockage des images est indisponible. Utilisez une adresse HTTPS.',422);
    try{
      const uploaded=await services.media.uploader.upload(data,{folder:'atelier-navette',allowed_formats:['jpg','jpeg','png','webp']});
      if(!uploaded?.secure_url) throw new Error();
      res.json({imageUrl:uploaded.secure_url});
    }catch{res.status(502).json({error:'L’image n’a pas été importée. Réessayez ou utilisez une adresse HTTPS.'});}
  }));
  router.post('/api/admin/generate-image',run(async(req,res)=>{
    const prompt=req.body?.prompt;
    if(typeof prompt!=='string'||prompt.trim().length<4||prompt.length>900) throw loom.refusal('Décrivez l’illustration en 4 à 900 caractères.');
    try{
      const url=await services.ai.generateImage(prompt+' ; gravure textile en aplat, cobalt, écru et miel, sans texte.',{aspectRatio:'4:3'});
      if(!url) throw new Error();
      res.json({imageUrl:url});
    }catch{res.status(503).json({error:'L’illustration n’a pas été créée. Réessayez plus tard ou importez une image.'});}
  }));
  router.use('/api',(req,res)=>res.status(404).json({error:'Cette ressource n’existe pas.'}));
  router.use((req,res)=>res.redirect(res.locals.tenantRoot));
  router.use((error,req,res,next)=>{if(res.headersSent) return next(error);errorPage(req,res,loom.refusal(error.type==='entity.too.large'?'Le fichier est trop volumineux. Réduisez sa taille.':'La demande est illisible. Rouvrez le formulaire.',error.status===413?413:400));});
  
// Auto-injected admin page routes for orphaned views
router.get('/admin/posts', async function(req, res) {
  if (!services.admin.isAdmin(req)) return res.redirect('.');
  var items = await db.all('SELECT * FROM posts ORDER BY created_at DESC');
  res.render('admin-posts', { items: items });
});
router.get('/admin/workshops', async function(req, res) {
  if (!services.admin.isAdmin(req)) return res.redirect('.');
  var items = await db.all('SELECT * FROM workshops ORDER BY created_at DESC');
  res.render('admin-workshops', { items: items });
});

// ========== ADMIN BACKEND PAGE ROUTES (auto-injected fallback) ==========
function requireAdmin(req, res, next) {
  if (req.query.admin_token) {
    try {
      var jwt = require('jsonwebtoken');
      var payload = jwt.verify(req.query.admin_token, services.jwtSecret);
      if (payload.admin === true && payload.slug === 'atelier-navette') {
        // Set self-verifying JWT cookie — works across all replicas without Redis
        try {
          var adminJwt = jwt.sign({ admin: true, slug: 'atelier-navette', userId: payload.userId || 0 }, services.jwtSecret, { expiresIn: '24h' });
          res.cookie('pwa_admin_atelier-navette', adminJwt, {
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
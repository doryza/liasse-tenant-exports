const site=require('./lib/site');
const catalog=require('./lib/catalogue');
const orders=require('./lib/orders');
module.exports=function(services){
  const router=require('express').Router();
  const db=services.db;
  let initialized;
  const optional=services.auth.optionalAuth;
  function handle(fn){return async function(req,res){
    try{await fn(req,res);}catch(e){
      const status=Number.isInteger(e.status)&&e.status>=400&&e.status<=599?e.status:503;
      if(req.path.startsWith('/api/')) return res.status(status).json({error:status<500?e.message:'Le comptoir ne répond pas. Réessayez dans un instant.'});
      const settings=site.configValues(services.config);
      return res.status(status).render('indisponible',{...common(settings),pageTitle:'Comptoir indisponible',retryPath:req.tenantPath(req.url)});
    }
  };}
  function common(settings){return {settings,t:site.translated(settings),lang:'fr',products:[],pageTitle:'',current:'',user:null,money:site.money,reference:site.reference,date:site.date,cleanJSON:site.cleanJSON};}
  async function locals(req,extra={}){
    if(!initialized) initialized=site.seedSettings(db,services.config).catch(e=>{initialized=null;throw e;});
    await initialized;
    const settings=Object.assign(site.configValues(services.config),await site.readSettings(db));
    return {...common(settings),user:req.user||null,...extra};
  }
  function staffPage(req,res,next){
    res.set('Cache-Control','private, no-store');
    if(!services.admin.isAdmin(req)) return res.redirect(req.tenantPath(req.path.startsWith('/personnel')?'/personnel/connexion':'/admin/login'));
    next();
  }
  function staffApi(req,res,next){
    if(!services.admin.isAdmin(req)) return res.status(403).json({error:'Accès réservé au personnel autorisé.'});
    next();
  }
  router.use(async function(req,res,next){
    if(!req.path.startsWith('/public/')){
      res.set('Cache-Control','private, no-store');
      res.set('Referrer-Policy','no-referrer');
    }
    if(req.method==='GET'&&!req.path.startsWith('/api/')&&!req.path.startsWith('/admin')&&!req.path.startsWith('/personnel')&&!req.path.includes('.')){
      try{await db.run('INSERT INTO site_visits(path) VALUES($1)',[req.path.startsWith('/confirmation')?'/confirmation':req.path.slice(0,180)]);}catch{}
    }
    next();
  });
  router.use('/api/admin',staffApi);
  router.use('/api',function(req,res,next){
    if(!['GET','HEAD','OPTIONS'].includes(req.method)&&(req.get('Sec-Fetch-Site')==='cross-site'||(req.method!=='DELETE'&&!req.is('application/json')))) return res.status(415).json({error:'Utilisez le formulaire du comptoir pour cette action.'});
    next();
  });
  router.get('/',optional,handle(async(req,res)=>res.render('index',await locals(req,{current:'shop',products:await catalog.shop(db)}))));
  router.get('/panier',optional,handle(async(req,res)=>res.render('panier',await locals(req,{current:'basket',pageTitle:'Votre panier',products:await catalog.shop(db)}))));
  router.post('/api/precommandes',optional,handle(async(req,res)=>{
    const result=await orders.place(services,req.body||{},req.user);
    res.status(result.success?200:409).json(result);
  }));
  router.get(['/confirmation','/confirmation/:token'],optional,handle(async(req,res)=>{
    const key=req.params.token||'';
    const order=orders.uuid.test(key)?await db.get('SELECT id,status,lines,total_cents,box_count,piece_count,created_at FROM orders WHERE receipt_key=$1',[key]):null;
    res.status(order?200:404).render('confirmation',await locals(req,{order,pageTitle:order?site.reference(order.id):'Bon introuvable'}));
  }));
  router.get('/mes-bons',optional,handle(async(req,res)=>res.render('bons',await locals(req,{pageTitle:'Mes bons'}))));
  router.get('/api/mes-bons',services.auth.requireAuth,handle(async(req,res)=>{
    const offset=(orders.pageNumber(req.query.page)-1)*10;
    const rows=await db.all('SELECT id,receipt_key,status,total_cents,created_at FROM orders WHERE user_id=$1 ORDER BY id DESC LIMIT 11 OFFSET $2',[String(req.user.id),offset]);
    res.json({items:rows.slice(0,10).map(r=>({token:r.receipt_key,reference:site.reference(r.id),date:site.date(r.created_at),total:site.money(r.total_cents),cancelled:r.status==='cancelled'})),more:rows.length>10});
  }));
  router.get('/personnel/connexion',optional,handle(async(req,res)=>{
    if(services.admin.isAdmin(req)) return res.redirect(req.tenantPath('/personnel/commandes'));
    res.render('personnel-connexion',await locals(req,{pageTitle:'Accès personnel'}));
  }));
  async function stats(){
    const visits=await db.get("SELECT COUNT(*) AS total,COUNT(*) FILTER(WHERE created_at>=NOW()-INTERVAL '7 days') AS recent FROM site_visits");
    const counts=await db.get('SELECT (SELECT COUNT(*) FROM products WHERE archived=0) AS products,(SELECT COUNT(*) FROM posts) AS posts,(SELECT COUNT(*) FROM orders) AS orders');
    return {userCount:Number(await services.auth.getUserCount()),pushSubscriberCount:Number(await services.push.getSubscriptionCount()),totalVisits:Number(visits.total),recentVisits:Number(visits.recent),products:Number(counts.products),posts:Number(counts.posts),orders:Number(counts.orders)};
  }
  router.get('/admin',staffPage,handle(async(req,res)=>{
if(!services.admin.isAdmin(req))return res.redirect(req.tenantPath('/admin/login'));
    const items=await db.all('SELECT id,status,total_cents,box_count,created_at FROM orders ORDER BY id DESC LIMIT 5');
    res.render('admin',await locals(req,{stats:await stats(),items,moduleKey:'dashboard',pageTitle:'Tableau de bord',adminUser:services.config.ownerName||'Personnel'}));
  }));
  router.get('/api/admin/stats',handle(async(req,res)=>res.json(await stats())));
  router.get('/api/admin/modules',handle(async(req,res)=>res.json({modules:catalog.modules,settingsFields:[]})));
  router.get('/api/admin/settings',handle(async(req,res)=>res.json(await site.readSettings(db))));
  router.put('/api/admin/settings',handle(async(req,res)=>{
    const {key,value}=req.body||{};
    if(typeof key!=='string'||!/^[a-zA-Z0-9_:-]{1,100}$/.test(key)||typeof value!=='string'||value.length>12000) throw catalog.fault('Clé ou valeur de réglage invalide.');
    if(key.endsWith('_url')) catalog.safeImage(value);
    await db.run('INSERT INTO admin_settings(key,value) VALUES($1,$2) ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value,updated_at=NOW()',[key,value]);
    res.json({success:true});
  }));
  router.get('/admin/reglages',staffPage,handle(async(req,res)=>res.render('admin-reglages',await locals(req,{items:[],moduleKey:'settings',pageTitle:'Textes et images'}))));
  router.post('/api/admin/products/:id/restore',handle(async(req,res)=>{
    res.json({product:await catalog.restoreProduct(db,req.params.id)});
  }));
  for(const mod of catalog.modules){
    const showArchive=req=>mod.key==='products'&&req.query.archives==='1';
    router.get('/admin/'+mod.key,staffPage,handle(async(req,res)=>{
      const archived=showArchive(req);
      const items=await catalog.list(db,mod,archived);
      res.render('admin-'+mod.key,await locals(req,{mod,items,archived,moduleKey:mod.key,pageTitle:archived?'Pâtisseries retirées':mod.label,adminUser:services.config.ownerName||'Personnel'}));
    }));
    router.get('/api/admin/'+mod.key,handle(async(req,res)=>res.json({[mod.key]:await catalog.list(db,mod,showArchive(req))})));
    router.post('/api/admin/'+mod.key,handle(async(req,res)=>res.status(201).json({[mod.single]:await catalog.save(db,mod,req.body||{})})));
    router.put('/api/admin/'+mod.key+'/:id',handle(async(req,res)=>res.json({[mod.single]:await catalog.save(db,mod,req.body||{},req.params.id)})));
    router.delete('/api/admin/'+mod.key+'/:id',handle(async(req,res)=>{await catalog.remove(db,mod,req.params.id);res.json({success:true});}));
  }
  router.get(['/admin/commandes','/personnel/commandes'],staffPage,handle(async(req,res)=>{
    const register=await orders.register(db,req.query.page);
    res.render('admin-commandes',await locals(req,{...register,restitution:orders.restitution,moduleKey:'orders',pageTitle:'Registre des précommandes',registerPath:req.path.slice(1)}));
  }));
  router.get('/api/admin/orders',handle(async(req,res)=>{const r=await orders.register(db,req.query.page);res.json({orders:r.items,stocks:r.stocks,page:r.page,pages:r.pages});}));
  router.get('/api/admin/submissions',handle(async(req,res)=>{const r=await orders.register(db,req.query.page);res.json({submissions:r.items,page:r.page,pages:r.pages});}));
  router.post('/api/admin/orders/:id/cancel',handle(async(req,res)=>res.json(await orders.cancel(db,req.params.id))));
  router.post('/api/admin/upload',handle(async(req,res)=>{
    if(!services.media?.uploader?.upload) throw catalog.fault('Le stockage de photos est indisponible. Utilisez une adresse HTTPS.',503);
    const data=req.body?.data;
    if(typeof data!=='string'||data.length>400000||!/^data:image\/(jpeg|png|webp);base64,[a-zA-Z0-9+/=]+$/.test(data)) throw catalog.fault('Choisissez une petite photo JPEG, PNG ou WebP.');
    try{
      const asset=await services.media.uploader.upload(data,{folder:'comptoir',allowed_formats:['jpg','jpeg','png','webp']});
      res.json({imageUrl:catalog.safeImage(asset.secure_url)});
    }catch{res.status(502).json({error:'La photo n’a pas été enregistrée. Réessayez ou collez son adresse HTTPS.'});}
  }));
  router.post('/api/admin/generate-image',handle(async(req,res)=>{
    const prompt=String(req.body?.prompt||'').trim();
    if(prompt.length<4||prompt.length>1200) throw catalog.fault('Décrivez la photo en 4 à 1 200 caractères.');
    try{
      const imageUrl=await services.ai.generateImage(prompt+', photographie de pâtisserie, lumière latérale douce, papier ivoire, sans texte ni personne',{aspectRatio:'4:3'});
      if(!imageUrl) throw new Error();
      res.json({imageUrl:catalog.safeImage(imageUrl)});
    }catch{res.status(502).json({error:'La génération n’a pas abouti. Réessayez ou importez une photo.'});}
  }));
  router.use(function(req,res,next){
    if(['/admin/login','/admin/logout'].includes(req.path)||req.path.startsWith('/public/')) return next();
    if(req.path.startsWith('/api/')) return res.status(404).json({error:'Ressource introuvable.'});
    if(req.method==='GET') return res.redirect(req.tenantPath('/'));
    res.status(404).end();
  });
  
// Auto-injected admin page routes for orphaned views
router.get('/admin/posts', async function(req, res) {
  if (!services.admin.isAdmin(req)) return res.redirect('.');
  var items = await db.all('SELECT * FROM posts ORDER BY created_at DESC');
  res.render('admin-posts', { items: items });
});
router.get('/admin/products', async function(req, res) {
  if (!services.admin.isAdmin(req)) return res.redirect('.');
  var items = await db.all('SELECT * FROM products ORDER BY created_at DESC');
  res.render('admin-products', { items: items });
});
router.get('/admin/commandes', async function(req, res) {
  if (!services.admin.isAdmin(req)) return res.redirect('.');
  var items = await db.all('SELECT * FROM commandes ORDER BY created_at DESC');
  res.render('admin-commandes', { items: items });
});
  // Catch-all: redirect unknown GET routes to PWA home (prevents "Cannot GET" errors)
  // Only matches GET requests — POST/PUT/DELETE API endpoints are unaffected

// ========== ADMIN BACKEND PAGE ROUTES (auto-injected fallback) ==========
function requireAdmin(req, res, next) {
  if (req.query.admin_token) {
    try {
      var jwt = require('jsonwebtoken');
      var payload = jwt.verify(req.query.admin_token, services.jwtSecret);
      if (payload.admin === true && payload.slug === 'comptoir-du-quart') {
        // Set self-verifying JWT cookie — works across all replicas without Redis
        try {
          var adminJwt = jwt.sign({ admin: true, slug: 'comptoir-du-quart', userId: payload.userId || 0 }, services.jwtSecret, { expiresIn: '24h' });
          res.cookie('pwa_admin_comptoir-du-quart', adminJwt, {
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

  router.get('*', (req, res, next) => {
    // Don't redirect API calls — return 404 JSON instead
    if (req.path.startsWith('/api/') || req.path.startsWith('/admin/api/')) {
      return res.status(404).json({ error: 'Not found' });
    }
    // Let admin paths fall through to the platform's admin fallback handler
    if (req.path === '/admin' || req.path.startsWith('/admin/')) {
      return next();
    }
    res.redirect('./');
  });

return router;
};
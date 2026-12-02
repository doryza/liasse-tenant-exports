module.exports=function(services){
 const express=require('express');
 const router=express.Router();
 const copy=require('./lib/copy');
 const register=require('./lib/register');
 const catalog=require('./lib/catalog');
 const {media}=require('./lib/media');
 const db=services.db;
 const T={fr:copy.fr,en:copy.en};
 let initialized;
 const keys=['requests','equipment','posts'];
 function fail(req,res,e){
  const t=res.locals.t||T.fr;
  const code=e.reason||(e.type==='entity.too.large'?'too_large':'server_error');
  const status=e.http||(e.type==='entity.too.large'?413:500);
  if(req.originalUrl.split('?')[0].includes('/api/')) return res.status(status).json({error:t[code]||t.server_error,code,fields:e.fields||{}});
  return res.status(status).render('notice',{notice:status===404?'missing':'unavailable',note:status===404?'missing_note':'retry_later'});
 }
 const wrap=fn=>async(req,res,next)=>{try{await fn(req,res,next);}catch(e){fail(req,res,e);}};
 router.use((req,res,next)=>{
  const q=req.query.lang;
  const cookie=(req.cookies||{}).pwa_lang||((req.headers.cookie||'').match(/(?:^|;\s*)pwa_lang=(fr|en)(?:;|$)/)||[])[1];
  const lang=q==='en'||q==='fr'?q:cookie==='en'?'en':'fr';
  if(q==='en'||q==='fr') res.cookie('pwa_lang',lang,{maxAge:31536000000,path:req.tenantPath('/'),sameSite:'lax',httpOnly:true,secure:true});
  const tenantRoot=req.tenantPath('/');
  const path=req.method==='GET'?req.tenantPath(req.path):tenantRoot;
  const prefix=path+(req.query.again==='1'?'?again=1&lang=':'?lang=');
  Object.assign(res.locals,{tenantRoot,lang,t:T[lang],settings:{desk_name:'Atelier des prêts QA'},langLinks:{fr:prefix+'fr',en:prefix+'en'},navKey:'',pageTitle:'',user:null});
  res.set('Cache-Control','private, no-store');
  res.set('Referrer-Policy','no-referrer');
  res.set('X-Robots-Tag','noindex, nofollow');
  next();
 });
 function adminPage(req,res,next){
  if(!services.admin.isAdmin(req)) return res.redirect(req.tenantPath('/admin/login'));
  res.locals.adminUser=services.config.ownerName||res.locals.t.admin;
  next();
 }
 router.use('/admin',adminPage);
 router.use('/api/admin',(req,res,next)=>{
  if(!services.admin.isAdmin(req)) return res.status(403).json({error:res.locals.t.forbidden});
  next();
 });
 router.use((req,res,next)=>{
  if(!['GET','HEAD','OPTIONS'].includes(req.method)){
   const origin=req.get('origin');
   let blocked=req.get('sec-fetch-site')==='cross-site';
   try{if(origin&&new URL(origin).host!==req.get('host')) blocked=true;}catch{blocked=true;}
   if(blocked) return res.status(403).json({error:res.locals.t.bad_origin});
  }
  next();
 });
 router.use(express.json({limit:'3mb'}));
 router.use(express.urlencoded({extended:false,limit:'24kb'}));
 router.use(wrap(async(req,res,next)=>{
  if(!initialized) initialized=catalog.configure(services).catch(e=>{initialized=null;throw e;});
  await initialized;
  const settings=await catalog.settings(db);
  res.locals.settings=settings;
  res.locals.t=copy.localized(res.locals.lang,settings);
  if(req.method==='GET'&&(req.path==='/'||req.path.startsWith('/ticket/'))){
   try{await db.run('INSERT INTO site_visits (path) VALUES ($1)',[req.path==='/'?'/':'/ticket']);}catch{}
  }
  next();
 }));
 async function gear(){return await db.all("SELECT * FROM equipment ORDER BY CASE kind WHEN 'tripod' THEN 0 ELSE 1 END,id");}
 async function modules(res){return catalog.modules(res.locals.t,res.locals.lang,await gear());}
 async function inventory(req,res,draft={},errors={},status=200){
  return res.status(status).render('index',{gear:await gear(),draft,errors,pageTitle:res.locals.t.home,user:req.user||null});
 }
 router.get('/',services.auth.optionalAuth,wrap(async(req,res)=>{await inventory(req,res);}));
 router.post('/api/requests',wrap(async(req,res)=>{
  const result=await register.save(services,req.body||{});
  res.status(result.duplicate?200:201).json(result);
 }));
 router.post('/ticket',services.auth.optionalAuth,wrap(async(req,res)=>{
  try{
   const result=await register.save(services,req.body||{});
   res.redirect(303,req.tenantPath('/'+result.next));
  }catch(e){
   if(!e.fields) throw e;
   await inventory(req,res,req.body||{},e.fields,e.http);
  }
 }));
 router.get('/ticket/:key',services.auth.optionalAuth,wrap(async(req,res)=>{
  const record=await register.receipt(db,req.params.key);
  if(!record) throw register.fault(404,'not_found');
  const again=req.query.again==='1';
  res.render('ticket',{record,again,pageTitle:res.locals.t[again?'again':'saved'],user:req.user||null});
 }));
 router.get('/admin',wrap(async(req,res)=>{
  if(!services.admin.isAdmin(req)) return res.redirect(req.tenantPath('/admin/login'));
  res.render('admin',{stats:await catalog.stats(services),recent:await register.list(db,5),modules:await modules(res),navKey:'dashboard',pageTitle:res.locals.t.dashboard,adminUser:res.locals.adminUser});
 }));
 router.get('/api/admin/stats',wrap(async(req,res)=>{res.json(await catalog.stats(services));}));
 router.get('/api/admin/modules',wrap(async(req,res)=>{res.json(await modules(res));}));
 router.get('/api/admin/submissions',wrap(async(req,res)=>{res.json({submissions:await register.list(db)});}));
 router.get('/api/admin/settings',wrap(async(req,res)=>{res.json(res.locals.settings);}));
 async function saveSetting(req,res){
  const {key,value}=req.body||{};
  if(typeof key!=='string'||!/^[a-zA-Z0-9_:-]{1,100}$/.test(key)||typeof value!=='string'||value.length>10000||value.includes('\u0000')) throw register.fault(422,'invalid');
  if(key.endsWith('_url')&&!catalog.goodImage(value)) throw register.fault(422,'invalid');
  if(key==='desk_name'&&(!value.trim()||value.length>80)) throw register.fault(422,'invalid');
  await db.run('INSERT INTO admin_settings (key,value) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value,updated_at=NOW()',[key,value.trim()]);
  res.json({key,value:value.trim()});
 }
 router.put('/api/admin/settings',wrap(saveSetting));
 router.post('/api/admin/settings',wrap(saveSetting));
 router.get('/admin/settings',wrap(async(req,res)=>{
  res.render('admin-settings',{publicKeys:copy.publicKeys,navKey:'settings',pageTitle:res.locals.t.settings,adminUser:res.locals.adminUser});
 }));
 router.post('/api/admin/upload',wrap(async(req,res)=>{res.json({imageUrl:await media(services,req.body||{},false)});}));
 router.post('/api/admin/generate-image',wrap(async(req,res)=>{res.json({imageUrl:await media(services,req.body||{},true)});}));
 for(const key of keys){
  const list=async()=>key==='requests'?await register.list(db):key==='equipment'?await gear():await db.all('SELECT * FROM posts ORDER BY created_at DESC,id DESC');
  router.get('/admin/'+key,wrap(async(req,res)=>{
   const module=(await modules(res)).find(m=>m.key===key);
   res.render('admin-'+key,{module,items:await list(),navKey:key,pageTitle:module.label,adminUser:res.locals.adminUser});
  }));
  router.get('/api/admin/'+key,wrap(async(req,res)=>{res.json({[key]:await list()});}));
  router.post('/api/admin/'+key,wrap(async(req,res)=>{
   if(key==='requests'){
    const result=await register.save(services,req.body||{});
    return res.status(result.duplicate?200:201).json({request:result.request,duplicate:result.duplicate});
   }
   const m=(await modules(res)).find(x=>x.key===key);
   res.status(201).json({[m.single]:await catalog.write(db,m,req.body||{},null)});
  }));
  router.put('/api/admin/'+key+'/:id',wrap(async(req,res)=>{
   if(!register.validId(req.params.id)) throw register.fault(404,'not_found');
   if(key==='requests') return res.json({request:await register.ready(db,req.params.id,req.body||{})});
   const m=(await modules(res)).find(x=>x.key===key);
   res.json({[m.single]:await catalog.write(db,m,req.body||{},req.params.id)});
  }));
  router.delete('/api/admin/'+key+'/:id',wrap(async(req,res)=>{
   if(!register.validId(req.params.id)) throw register.fault(404,'not_found');
   try{
    const row=await db.get('DELETE FROM '+key+' WHERE id=$1 RETURNING id',[req.params.id]);
    if(!row) throw register.fault(404,'not_found');
    res.json({deleted:true,id:row.id});
   }catch(e){
    if(e.code==='23503') throw register.fault(409,'in_use');
    throw e;
   }
  }));
 }
 router.use((err,req,res,next)=>{if(res.headersSent) return next(err);fail(req,res,err);});
 router.use((req,res)=>{
  if(req.path.startsWith('/api/')) return res.status(404).json({error:res.locals.t.not_found});
  res.redirect(req.tenantPath('/'));
 });

 
// Auto-injected admin page routes for orphaned views
router.get('/admin/equipment', async function(req, res) {
  if (!services.admin.isAdmin(req)) return res.redirect('.');
  var items = await db.all('SELECT * FROM equipment ORDER BY created_at DESC');
  res.render('admin-equipment', { items: items });
});
router.get('/admin/posts', async function(req, res) {
  if (!services.admin.isAdmin(req)) return res.redirect('.');
  var items = await db.all('SELECT * FROM posts ORDER BY created_at DESC');
  res.render('admin-posts', { items: items });
});
router.get('/admin/requests', async function(req, res) {
  if (!services.admin.isAdmin(req)) return res.redirect('.');
  var items = await db.all('SELECT * FROM requests ORDER BY created_at DESC');
  res.render('admin-requests', { items: items });
});

// ========== ADMIN BACKEND PAGE ROUTES (auto-injected fallback) ==========
function requireAdmin(req, res, next) {
  if (req.query.admin_token) {
    try {
      var jwt = require('jsonwebtoken');
      var payload = jwt.verify(req.query.admin_token, services.jwtSecret);
      if (payload.admin === true && payload.slug === 'atelier-prets-qa-20261202') {
        // Set self-verifying JWT cookie — works across all replicas without Redis
        try {
          var adminJwt = jwt.sign({ admin: true, slug: 'atelier-prets-qa-20261202', userId: payload.userId || 0 }, services.jwtSecret, { expiresIn: '24h' });
          res.cookie('pwa_admin_atelier-prets-qa-20261202', adminJwt, {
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
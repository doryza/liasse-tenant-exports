const library = require('./lib/library');
const {modules,problem} = require('./lib/modules');
const {copy,translate} = require('./lib/words');
const images = require('./lib/images');
module.exports = function(services) {
  const express = require('express');
  const router = express.Router();
  const db = services.db;
  let configReady;
  function handle(fn) {
    return async function(req,res,next) {
      try { await fn(req,res,next); } catch (error) { next(error); }
    };
  }
  function requireAdmin(req,res,next) {
    res.set('Cache-Control','private, no-store');
    if (services.admin.isAdmin(req)) return next();
    if (req.originalUrl.split('?')[0].includes('/api/admin')) return res.status(403).json({error:'Accès réservé à l’administration du club.'});
    return res.redirect(req.tenantPath('/admin/login'));
  }
  function sameSite(req,res,next) {
    if (['GET','HEAD','OPTIONS'].includes(req.method)) return next();
    try {
      const source = new URL(req.get('origin') || req.get('referer'));
      if (['http:','https:'].includes(source.protocol) && source.host===req.get('host') && (!req.secure || source.protocol==='https:') && req.get('sec-fetch-site')!=='cross-site') return next();
    } catch {}
    return next(problem('Rouvrez le cabinet du club avant d’enregistrer cette modification.',403));
  }
  async function locals() {
    if (!configReady) configReady = library.initializeContact(db,services.config).catch(e=>{configReady=null;throw e;});
    await configReady;
    const settings = await library.settings(db);
    return {settings,t:translate(settings),lang:'fr'};
  }
  function adminLocals(req,active) {
    return {modules,active,adminUser:{name:services.config?.ownerName || 'Administration'},notice:req.query.enregistre==='1'?'Modifications enregistrées.':req.query.retire==='1'?'Fiche retirée.':''};
  }
  router.use((req,res,next)=>{
    res.set('Referrer-Policy','same-origin');
    res.set('X-Content-Type-Options','nosniff');
    const root = req.tenantPath('/');
    res.locals.tenantRoot = root.endsWith('/') ? root : root+'/';
    next();
  });
  router.use(async function(req,res,next) {
    if (req.method==='GET' && req.path==='/') {
      try { await db.run('INSERT INTO site_visits (path) VALUES ($1)',[req.path]); } catch {}
    }
    next();
  });
  router.get('/',services.auth.optionalAuth,handle(async (req,res)=>{
    const common = await locals();
    const data = await library.collection(db,req.query);
    res.render('index',Object.assign(common,data,{user:req.user || null}));
  }));
  router.use('/api/admin',requireAdmin,sameSite,express.json({limit:'3mb'}));
  router.get('/api/admin/modules',handle(async (req,res)=>{res.json(modules);}));
  router.get('/api/admin/stats',handle(async (req,res)=>{res.json(await library.stats(services));}));
  router.get('/api/admin/submissions',handle(async (req,res)=>{res.json({submissions:[]});}));
  router.get('/api/admin/settings',handle(async (req,res)=>{res.json(await library.settings(db));}));
  router.put('/api/admin/settings',handle(async (req,res)=>{
    await library.saveSetting(db,req.body);
    res.json({success:true});
  }));
  router.post('/api/admin/upload',handle(async (req,res)=>{res.json({imageUrl:await images.upload(services,req.body)});}));
  let generating = false;
  router.post('/api/admin/generate-image',handle(async (req,res)=>{
    if (generating) throw problem('Une illustration est en cours de génération. Attendez sa fin.',429);
    generating = true;
    try { res.json({imageUrl:await images.generate(services,req.body)}); } finally { generating=false; }
  }));
  for (const mod of modules) {
    const endpoint = '/api/admin/'+mod.key;
    router.get(endpoint,handle(async (req,res)=>{res.json({[mod.key]:await library.all(db,mod)});}));
    router.post(endpoint,handle(async (req,res)=>{res.status(201).json({[mod.recordKey]:await library.write(db,mod,req.body)});}));
    router.put(endpoint+'/:id',handle(async (req,res)=>{res.json({[mod.recordKey]:await library.write(db,mod,req.body,req.params.id)});}));
    router.delete(endpoint+'/:id',handle(async (req,res)=>{
      await library.remove(db,mod,req.params.id);
      res.json({success:true});
    }));
  }
  router.get('/admin',handle(async function(req,res) {
    if (!services.admin.isAdmin(req)) return res.redirect(req.tenantPath('/admin/login'));
    res.set('Cache-Control','private, no-store');
    const stats = await library.stats(services);
    const recent = await db.all('SELECT id,name,habitat,published,updated_at FROM plants ORDER BY updated_at DESC,id LIMIT 5');
    res.render('admin',Object.assign(await locals(),adminLocals(req,'admin'),{stats,recent}));
  }));
  for (const mod of modules) {
    router.get('/admin/'+mod.key,requireAdmin,handle(async (req,res)=>{
      res.render('admin-'+mod.key,Object.assign(await locals(),adminLocals(req,mod.key),{mod,items:await library.all(db,mod)}));
    }));
  }
  router.get('/admin/settings',requireAdmin,handle(async (req,res)=>{
    const common = await locals();
    res.render('admin-settings',Object.assign(common,adminLocals(req,'settings'),{fields:library.settingFields(common.settings)}));
  }));
  router.post('/admin/settings',requireAdmin,sameSite,express.urlencoded({extended:false,limit:'16kb'}),handle(async (req,res)=>{
    await library.saveSetting(db,req.body);
    res.redirect(303,req.tenantPath('/admin/settings')+'?enregistre=1');
  }));
  router.use('/api',(req,res)=>res.status(404).json({error:'Cette ressource est introuvable.'}));
  router.use((req,res,next)=>{
    if (req.method!=='GET' || req.path.includes('.') || ['/admin/login','/admin/logout'].includes(req.path)) return next();
    res.redirect(res.locals.tenantRoot);
  });
  router.use((err,req,res,next)=>{
    if (res.headersSent) return next(err);
    const status = [400,403,404,413,429,502,503,504].includes(err.status)?err.status:503;
    const message = err.type==='entity.parse.failed'?'Les données ne sont pas lisibles. Rouvrez le formulaire.':status===413?'Le fichier est trop volumineux. Choisissez une image plus petite.':err.status && err.status===status?err.message:'Le cabinet est temporairement indisponible. Réessayez dans un instant.';
    if (req.originalUrl.split('?')[0].includes('/api/')) return res.status(status).json({error:message});
    res.status(status).render('indisponible',{settings:copy,t:translate({}),lang:'fr',detail:req.path.startsWith('/admin')?message:''});
  });
  
// Auto-injected admin page routes for orphaned views
router.get('/admin/plants', async function(req, res) {
  if (!services.admin.isAdmin(req)) return res.redirect('.');
  var items = await db.all('SELECT * FROM plants ORDER BY created_at DESC');
  res.render('admin-plants', { items: items });
});
router.get('/admin/posts', async function(req, res) {
  if (!services.admin.isAdmin(req)) return res.redirect('.');
  var items = await db.all('SELECT * FROM posts ORDER BY created_at DESC');
  res.render('admin-posts', { items: items });
});

return router;
};
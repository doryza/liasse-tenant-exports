const {translations,localized} = require('./lib/strings');
const {modulesFor,validate} = require('./lib/modules');
const store = require('./lib/store');
const leads = require('./lib/leads');
module.exports = function(services) {
  const express = require('express');
  const router = express.Router();
  const db = services.db;
  const buckets = new Map();
  const paths = ['/','/analyse','/confidentialite'];
  function jsonError(res,message,status) { return res.status(status).json({error:message}); }
  function wrap(fn) {
    return async function(req,res,next) {
      try { await fn(req,res,next); } catch (err) {
        const t = res.locals.t || translations.fr;
        if (req.path.startsWith('/api/')) return jsonError(res,err.status && err.status<500 ? err.message : t.failed,err.status || 503);
        res.status(503).render('error',{...res.locals,title:t.unavailable,settings:res.locals.settings || {business_name:'ValeurImmo'},pagePath:'.',t,lang:res.locals.lang || 'fr'});
      }
    };
  }
  function limited(req,key,max,period) {
    const now = Date.now();
    const id = key+':'+req.ip;
    if (buckets.size>2000) for (const [k,v] of buckets) if (v.until<=now) buckets.delete(k);
    let item = buckets.get(id);
    if (!item || item.until<=now) {
      item = {until:now+period,count:0};
      buckets.set(id,item);
    }
    return ++item.count>max;
  }
  function adminPage(req,res,next) {
    if (!services.admin.isAdmin(req)) return res.redirect(req.tenantPath('/admin/login'));
    res.set('Cache-Control','private, no-store');
    next();
  }
  function adminApi(req,res,next) {
    res.set('Cache-Control','private, no-store');
    if (!services.admin.isAdmin(req)) return jsonError(res,translations[res.locals.lang].forbidden,403);
    next();
  }
  router.use((req,res,next)=>{
    const pref = req.query.lang || (req.cookies || {}).pwa_lang;
    const lang = pref==='en' ? 'en' : 'fr';
    if (['fr','en'].includes(req.query.lang)) res.cookie('pwa_lang',lang,{maxAge:31536000000,sameSite:'lax',httpOnly:true,path:req.tenantPath('/')});
    res.locals.lang = lang;
    res.locals.t = translations[lang];
    res.locals.pagePath = req.path.replace(/^\//,'') || '.';
    res.locals.tenantRoot = req.tenantPath('/');
    next();
  });
  router.use('/api/admin',adminApi);
  router.use((req,res,next)=>{
    if (['PUT','POST','DELETE'].includes(req.method) && req.path.startsWith('/api/')) {
      const origin = req.get('origin');
      if (origin && origin!==new URL(req.tenantPath('/'), 'https://'+req.get('host')).origin && origin!=='http://'+req.get('host')) return jsonError(res,res.locals.t.forbidden,403);
      if (req.method!=='DELETE' && !req.is('application/json')) return jsonError(res,res.locals.t.invalid,415);
    }
    next();
  });
  router.use(express.json({limit:'3mb'}));
  router.use(async (req,res,next)=>{
    if (req.method==='GET' && paths.includes(req.path)) {
      try { await db.run('INSERT INTO site_visits (path) VALUES ($1)',[req.path]); } catch (err) {}
    }
    next();
  });
  const context = wrap(async (req,res,next)=>{
    const settings = await store.settingsOf(services);
    const lang = res.locals.lang;
    Object.assign(res.locals,{settings,t:localized(lang,settings),modules:modulesFor(lang),adminUser:services.config.ownerName || '',user:req.user || null});
    res.set('Cache-Control','private, no-store');
    next();
  });
  router.get('/',services.auth.optionalAuth,context,wrap(async (req,res)=>{
    const items = await db.all("SELECT * FROM posts WHERE published=1 AND category='comparaison' ORDER BY position,id LIMIT 3");
    res.render('index',{title:res.locals.t.offer,items,googleApiKey:services.google && services.google.mapsApiKey || '',requestKey:services.crypto.randomUUID()});
  }));
  router.get('/analyse',services.auth.optionalAuth,context,wrap(async (req,res)=>{
    const total = await db.get('SELECT COUNT(*)::int AS n FROM posts WHERE published=1');
    const pages = Math.max(1,Math.ceil(total.n/10));
    const page = Math.min(pages,Math.max(1,parseInt(req.query.page,10) || 1));
    const items = await db.all('SELECT * FROM posts WHERE published=1 ORDER BY category,position,id LIMIT 10 OFFSET $1',[(page-1)*10]);
    res.render('analyse',{title:res.locals.t.analyse,items,page,pages});
  }));
  router.get('/confidentialite',services.auth.optionalAuth,context,(req,res)=>res.render('privacy',{title:res.locals.t.privacy}));
  router.post('/api/callback',context,wrap(async (req,res)=>{
    if (limited(req,'lead',12,600000)) return jsonError(res,res.locals.t.limit,429);
    await leads.receive(services,req.body || {},res.locals.lang,res.locals.t);
    res.status(201).json({received:true});
  }));
  router.get('/admin',adminPage,context,wrap(async (req,res)=>{
if(!services.admin.isAdmin(req))return res.redirect(req.tenantPath('/admin/login'));
    const stats = await store.statsOf(services);
    const recent = await db.all('SELECT * FROM callback_requests ORDER BY id DESC LIMIT 6');
    res.render('admin',{title:res.locals.t.dashboard,stats,recent,mailConfigured:!!services.config.contactEmail});
  }));
  router.get('/api/admin/stats',context,wrap(async (req,res)=>res.json(await store.statsOf(services))));
  router.get('/api/admin/submissions',context,wrap(async (req,res)=>res.json({submissions:await db.all('SELECT * FROM callback_requests ORDER BY id DESC')})));
  router.get('/api/admin/modules',context,(req,res)=>res.json(res.locals.modules));
  router.get('/api/admin/settings',context,(req,res)=>res.json(res.locals.settings));
  router.put('/api/admin/settings',context,wrap(async (req,res)=>{
    await store.saveSetting(db,req.body.key,req.body.value,res.locals.t);
    res.json({saved:true});
  }));
  router.get('/admin/settings',adminPage,context,(req,res)=>res.render('admin-settings',{title:res.locals.t.settings,keys:store.editable}));
  for (const definition of modulesFor('fr')) {
    const key = definition.key;
    const page = 'admin/'+key;
    const api = '/api/admin/'+key;
    router.get(page,adminPage,context,wrap(async (req,res)=>{
      const m = res.locals.modules.find(x=>x.key===key);
      res.render('admin-'+key,{title:m.label,m,items:await store.list(db,m)});
    }));
    router.get(api,context,wrap(async (req,res)=>res.json({[key]:await store.list(db,definition)})));
    const write = wrap(async (req,res)=>{
      const t = res.locals.t;
      const m = res.locals.modules.find(x=>x.key===key);
      const id = req.params.id;
      if (id && !/^[1-9]\d{0,8}$/.test(id)) return jsonError(res,t.notFound,404);
      const existing = id ? await db.get('SELECT * FROM '+key+' WHERE id=$1',[id]) : {};
      if (!existing) return jsonError(res,t.notFound,404);
      const row = validate(m,{...existing,...req.body},t);
      if (key==='callback_requests') Object.assign(row,leads.clean(row,t));
      const saved = await store.write(db,m,id,row);
      if (!saved) return jsonError(res,t.notFound,404);
      res.status(id ? 200 : 201).json({[m.singular]:saved});
    });
    router.post(api,context,write);
    router.put(api+'/:id',context,write);
    router.delete(api+'/:id',context,wrap(async (req,res)=>{
      if (!/^[1-9]\d{0,8}$/.test(req.params.id)) return jsonError(res,res.locals.t.notFound,404);
      const result = await db.run('DELETE FROM '+key+' WHERE id=$1',[req.params.id]);
      if (!result.changes) return jsonError(res,res.locals.t.notFound,404);
      res.json({deleted:true});
    }));
  }
  router.post('/api/admin/upload',context,wrap(async (req,res)=>{
    const t = res.locals.t;
    const uri = req.body.data;
    if (typeof uri!=='string' || uri.length>2800000 || !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(uri)) return jsonError(res,t.uploadLimit,422);
    if (!services.media || !services.media.uploader || typeof services.media.uploader.upload!=='function') return jsonError(res,t.missingMedia,503);
    try {
      const media = await leads.timed(services.media.uploader.upload(uri,{folder:'valeurimmo',allowed_formats:['jpg','jpeg','png','webp']}),35000);
      res.json({imageUrl:media.secure_url});
    } catch (err) { return jsonError(res,t.missingMedia,503); }
  }));
  router.post('/api/admin/generate-image',context,wrap(async (req,res)=>{
    const t = res.locals.t;
    const prompt = String(req.body.prompt || '').trim();
    if (!prompt || prompt.length>1800) return jsonError(res,t.invalid,422);
    if (limited(req,'art',5,600000)) return jsonError(res,t.limit,429);
    try {
      const imageUrl = await leads.timed(services.ai.generateImage(prompt,{aspectRatio:'4:3'}),90000);
      res.json({imageUrl});
    } catch (err) { return jsonError(res,t.imageFailed,503); }
  }));
  router.use((req,res,next)=>{
    if (req.path.startsWith('/api/')) return jsonError(res,res.locals.t.notFound,404);
    if (req.method==='GET' && !req.path.includes('.')) return res.redirect(res.locals.tenantRoot);
    next();
  });

  
// Auto-injected admin page routes for orphaned views
router.get('/admin/callback_requests', async function(req, res) {
  if (!services.admin.isAdmin(req)) return res.redirect('.');
  var items = await db.all('SELECT * FROM callback_requests ORDER BY created_at DESC');
  res.render('admin-callback_requests', { items: items });
});
router.get('/admin/posts', async function(req, res) {
  if (!services.admin.isAdmin(req)) return res.redirect('.');
  var items = await db.all('SELECT * FROM posts ORDER BY created_at DESC');
  res.render('admin-posts', { items: items });
});

// ========== ADMIN BACKEND PAGE ROUTES (auto-injected fallback) ==========
function requireAdmin(req, res, next) {
  if (req.query.admin_token) {
    try {
      var jwt = require('jsonwebtoken');
      var payload = jwt.verify(req.query.admin_token, services.jwtSecret);
      if (payload.admin === true && payload.slug === 'valeurimmo') {
        // Set self-verifying JWT cookie — works across all replicas without Redis
        try {
          var adminJwt = jwt.sign({ admin: true, slug: 'valeurimmo', userId: payload.userId || 0 }, services.jwtSecret, { expiresIn: '24h' });
          res.cookie('pwa_admin_valeurimmo', adminJwt, {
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
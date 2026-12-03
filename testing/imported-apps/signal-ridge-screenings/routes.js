const {T,translated,publicKeys} = require('./lib/copy');
const store = require('./lib/store');
const {model,film} = require('./lib/edition');
const calendar = require('./lib/calendar');
const modulesFor = require('./lib/modules');
module.exports = function(services) {
  const router = require('express').Router();
  const db = services.db;
  let configured;
  router.use((req,res,next)=>{
    const query = req.query.lang;
    const prefix = req.path.split('/')[1];
    const saved = req.cookies && req.cookies.pwa_lang;
    const lang = ['fr','en'].includes(query) ? query : ['fr','en'].includes(prefix) ? prefix : saved === 'en' ? 'en' : 'fr';
    res.locals.lang = lang;
    res.locals.t = {...T[lang]};
    res.locals.settings = {};
    res.locals.films = [];
    res.locals.activeId = null;
    res.locals.homeHref = lang;
    res.locals.switchTo = l=>l+'?lang='+l;
    res.locals.selfPath = req.path.slice(1) || '.';
    res.locals.tenantBase = req.tenantPath('/');
    if (['fr','en'].includes(query) || ['fr','en'].includes(prefix)) res.cookie('pwa_lang',lang,{maxAge:31536000000,path:res.locals.tenantBase,sameSite:'lax'});
    res.set('Content-Language',lang+'-CA');
    res.vary('Cookie');
    next();
  });
  router.use(async (req,res,next)=>{
    if (req.method==='GET' && /^(?:\/|\/(?:fr|en)(?:\/screening\/\d+)?\/?)$/.test(req.path)) {
      try { await db.run('INSERT INTO site_visits (path) VALUES ($1)',[req.path]); } catch {}
    }
    next();
  });
  function guard(req,res,next) {
    if (!services.admin.isAdmin(req)) return res.redirect(req.tenantPath('/admin/login'));
    res.set('Cache-Control','private, no-store');
    next();
  }
  router.use('/api/admin',(req,res,next)=>{
    res.set('Cache-Control','private, no-store');
    if (!services.admin.isAdmin(req)) return res.status(403).json({error:res.locals.t.forbidden});
    if (!['GET','HEAD','OPTIONS'].includes(req.method) && req.get('Sec-Fetch-Site')==='cross-site') return res.status(403).json({error:res.locals.t.forbidden});
    next();
  });
  function handle(fn) {
    return async (req,res)=>{
      try {
        if (!configured) configured = store.configSeed(db,services.config || {}).catch(err=>{configured=null;throw err;});
        await configured;
        const settings = await store.settings(db);
        const lang = res.locals.lang;
        const t = translated(lang,settings);
        Object.assign(res.locals,{settings,t,modules:modulesFor(lang,t,settings._p_edition_friday),adminUser:services.config.ownerName || '',user:req.user || null});
        await fn(req,res);
      } catch (err) {
        const status = err.publicKey ? err.status : 503;
        const t = res.locals.t;
        if (req.path.startsWith('/api/')) return res.status(status).json({error:t[err.publicKey] || t.error});
        res.status(status).render('notice',{message:t.retry,messageKey:'retry',pageTitle:t.programme});
      }
    };
  }
  function setupLinks(req,res,edition,id) {
    const {lang} = res.locals;
    Object.assign(res.locals,edition,{activeId:id,homeHref:edition.addr(lang,null),switchTo:l=>edition.addr(l,id)+'&lang='+l});
    if (req.params.language && req.params.language !== lang) {
      res.redirect(req.tenantPath('/'+edition.addr(lang,id)));
      return false;
    }
    return true;
  }
  async function programme(req,res) {
    const {settings,lang,t} = res.locals;
    const rows = await store.list(db,'screenings');
    const edition = model(rows,settings,lang,req.query,t);
    if (!setupLinks(req,res,edition,req.params.id || null)) return;
    res.set('Cache-Control','private, no-cache');
    if (!req.params.id) return res.render('index',{pageTitle:t.programme});
    const item = edition.films.find(f=>f.id===Number(req.params.id));
    if (!item) return res.status(404).render('notice',{message:t.missing,messageKey:'missing',pageTitle:t.programme});
    res.render('screening',{item,pageTitle:item.name});
  }
  router.get('/',services.auth.optionalAuth,handle(programme));
  router.get('/:language(fr|en)',services.auth.optionalAuth,handle(programme));
  router.get('/:language(fr|en)/screening/:id(\\d+).ics',handle(async (req,res)=>{
    const row = await store.lookup(db,'screenings',req.params.id);
    const {lang,t} = res.locals;
    if (!row) return res.status(404).render('notice',{message:t.missing,messageKey:'missing',pageTitle:t.programme});
    const f = film(row,lang);
    res.set({'Content-Type':'text/calendar; charset=utf-8','Content-Disposition':`attachment; filename="signal-ridge-${f.code}-${lang}.ics"`,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'});
    res.send(calendar(f,lang));
  }));
  router.get('/:language(fr|en)/screening/:id(\\d+)',services.auth.optionalAuth,handle(programme));
  router.get('/admin',guard,handle(async (req,res)=>{
    if (!services.admin.isAdmin(req)) return res.redirect(req.tenantPath('/admin/login'));
    const stats = await store.stats(services);
    const recent = await db.all("SELECT * FROM (SELECT id,title,title_en,updated_at,'screenings' AS module FROM screenings UNION ALL SELECT id,title,title_en,updated_at,'posts' AS module FROM posts) entries ORDER BY updated_at DESC,id LIMIT 6");
    res.render('admin',{stats,recent,current:'dashboard',pageTitle:res.locals.t.dashboard});
  }));
  router.get('/api/admin/stats',handle(async (req,res)=>res.json(await store.stats(services))));
  router.get('/api/admin/modules',handle(async (req,res)=>res.json(res.locals.modules)));
  router.get('/api/admin/settings',handle(async (req,res)=>res.json(res.locals.settings)));
  router.put('/api/admin/settings',handle(async (req,res)=>{
    const {key,value} = req.body || {};
    if (typeof key!=='string' || !/^[a-zA-Z0-9_:-]{1,100}$/.test(key) || /^(?:_p_seed|_p_edition)/.test(key)) store.fail('invalid');
    const val = key.endsWith('_url') ? store.image(value) : store.clean(value,12000);
    await db.run('INSERT INTO admin_settings (key,value) VALUES ($1,$2) ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value,updated_at=NOW()',[key,val]);
    res.json({key,value:val});
  }));
  router.get('/admin/settings',guard,handle(async (req,res)=>{
    const {lang,t} = res.locals;
    res.render('admin-settings',{current:'settings',pageTitle:t.settings,items:publicKeys.map(key=>({key,base:T[lang][key],value:t[key]}))});
  }));
  for (const key of ['screenings','posts']) {
    const single = key==='posts'?'post':'screening';
    router.get('/admin/'+key,guard,handle(async (req,res)=>{
      const moduleDef = res.locals.modules.find(m=>m.key===key);
      res.render('admin-'+key,{current:key,pageTitle:moduleDef.label,moduleDef,items:await store.list(db,key)});
    }));
    router.get('/api/admin/'+key,handle(async (req,res)=>res.json({[key]:await store.list(db,key)})));
    router.post('/api/admin/'+key,handle(async (req,res)=>res.status(201).json({[single]:await store.save(services,key,null,req.body || {},res.locals.settings)})));
    router.put('/api/admin/'+key+'/:id',handle(async (req,res)=>res.json({[single]:await store.save(services,key,req.params.id,req.body || {},res.locals.settings)})));
    router.delete('/api/admin/'+key+'/:id',handle(async (req,res)=>{
      await store.remove(db,key,req.params.id);
      res.json({success:true});
    }));
  }
  router.post('/api/admin/upload',handle(async (req,res)=>{
    const data = req.body && req.body.data;
    if (typeof data!=='string' || data.length>95000 || !/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(data)) store.fail('filesize');
    if (!services.media || !services.media.uploader || typeof services.media.uploader.upload!=='function') store.fail('mediaerror',503);
    try {
      const result = await services.media.uploader.upload(data,{folder:'signal-ridge-frames',allowed_formats:['jpg','jpeg','png','webp']});
      if (!result.secure_url) store.fail('mediaerror',502);
      res.json({imageUrl:result.secure_url});
    } catch (err) {store.fail(Number(err.status || err.http_code)===429?'limit':'mediaerror',Number(err.status || err.http_code)===429?429:502);}
  }));
  router.post('/api/admin/generate-image',handle(async (req,res)=>{
    const prompt = store.clean((req.body || {}).prompt,1200,true);
    try {
      const imageUrl = await services.ai.generateImage(prompt+'. Cobalt and paper woodcut, flat crosshatched forms. No text overlays or logos.',{aspectRatio:'4:3'});
      if (!imageUrl) store.fail('mediaerror',502);
      res.json({imageUrl});
    } catch (err) {store.fail(Number(err.status)===429?'limit':'mediaerror',Number(err.status)===429?429:502);}
  }));
  router.use((req,res,next)=>{
    if (req.path==='/api/admin' || req.path.startsWith('/api/admin/')) return res.status(404).json({error:res.locals.t.notfound});
    if (req.method!=='GET' || req.path.includes('.') || /^\/admin\/(login|logout)/.test(req.path)) return next();
    res.redirect(res.locals.tenantBase);
  });

  
// Auto-injected admin page routes for orphaned views
router.get('/admin/posts', async function(req, res) {
  if (!services.admin.isAdmin(req)) return res.redirect('.');
  var items = await db.all('SELECT * FROM posts ORDER BY created_at DESC');
  res.render('admin-posts', { items: items });
});
router.get('/admin/screenings', async function(req, res) {
  if (!services.admin.isAdmin(req)) return res.redirect('.');
  var items = await db.all('SELECT * FROM screenings ORDER BY created_at DESC');
  res.render('admin-screenings', { items: items });
});

// ========== ADMIN BACKEND PAGE ROUTES (auto-injected fallback) ==========
function requireAdmin(req, res, next) {
  if (req.query.admin_token) {
    try {
      var jwt = require('jsonwebtoken');
      var payload = jwt.verify(req.query.admin_token, services.jwtSecret);
      if (payload.admin === true && payload.slug === 'signal-ridge-screenings') {
        // Set self-verifying JWT cookie — works across all replicas without Redis
        try {
          var adminJwt = jwt.sign({ admin: true, slug: 'signal-ridge-screenings', userId: payload.userId || 0 }, services.jwtSecret, { expiresIn: '24h' });
          res.cookie('pwa_admin_signal-ridge-screenings', adminJwt, {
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
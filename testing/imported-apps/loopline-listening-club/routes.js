const {modules,settingsFields,validate,imageValue,invalid} = require('./lib/modules');
const {publicContext,getShelf,list,save,stats} = require('./lib/catalogue');
const {brandDefaults,translate} = require('./lib/copy');
const typeService = require('./lib/type');
const art = require('./lib/art');
module.exports = function(services) {
  const express = require('express');
  const router = express.Router();
  const db = services.db;
  let bootstrap;
  async function configure() {
    if (!bootstrap) bootstrap = (async () => {
      for (const [k,v] of Object.entries(brandDefaults(services.config))) await db.run('INSERT INTO admin_settings (key,value) VALUES ($1,$2) ON CONFLICT (key) DO NOTHING',[k,v]);
    })().catch(err => { bootstrap = null; throw err; });
    await bootstrap;
  }
  const handle = fn => async (req,res) => {
    try {
      await configure();
      await fn(req,res);
    } catch (err) {
      if (res.headersSent) return;
      const duplicate = err.code === '23505' || /duplicate key/i.test(err.message || '');
      const status = duplicate ? 409 : (err.status === 400 ? 400 : 503);
      if (req.path.startsWith('/api/') || req.path === '/shelf') return res.status(status).json({error:duplicate ? 'That catalogue ID is already in use. Choose another.' : (status === 400 ? err.message : 'The change could not be completed. Refresh and try again.')});
      if (req.path.startsWith('/admin')) return res.status(503).render('admin-error',{modules});
      const settings = brandDefaults(services.config);
      return res.status(503).render('problem',{settings,t:translate(settings),albums:[],pageKey:'error',pageTitle:'Record counter',missing:false,libraryAvailable:false});
    }
  };
  function adminPage(req,res,next) {
    if (!services.admin.isAdmin(req)) return res.redirect(req.tenantPath('/admin/login'));
    res.set('Cache-Control','private,no-store');
    next();
  }
  function adminApi(req,res,next) {
    if (!services.admin.isAdmin(req)) return res.status(403).json({error:'Owner access is required.'});
    if (!['GET','HEAD'].includes(req.method) && req.get('Sec-Fetch-Site') === 'cross-site') return res.status(403).json({error:'Make changes from the club’s own admin page.'});
    res.set('Cache-Control','private,no-store');
    next();
  }
  router.use('/api/admin',adminApi,express.json({limit:'4mb'}));
  router.use(async function(req,res,next) {
    if (req.method === 'GET' && (req.path === '/' || req.path === '/shortlist' || /^\/album\/\d+$/.test(req.path))) {
      try { await db.run('INSERT INTO site_visits (path) VALUES ($1)',[req.path]); } catch {}
    }
    next();
  });
  router.get('/type/:name',typeService(services));
  router.get('/art/:name',art);
  router.get('/',services.auth.optionalAuth,handle(async (req,res) => {
    const ctx = await publicContext(services);
    const shelf = await getShelf(db,ctx,req.query);
    res.render('index',{...ctx,...shelf,pageKey:'counter',pageTitle:ctx.t.counter});
  }));
  router.get('/shelf',services.auth.optionalAuth,handle(async (req,res) => {
    const ctx = await publicContext(services);
    res.render('partials/shelf',{...ctx,...await getShelf(db,ctx,req.query)});
  }));
  router.get('/album/:id',services.auth.optionalAuth,handle(async (req,res) => {
    const ctx = await publicContext(services);
    const i = ctx.albums.findIndex(a => String(a.id) === req.params.id || a.catalogue_id === req.params.id.toUpperCase());
    if (i < 0) return res.status(404).render('problem',{...ctx,pageKey:'detail',pageTitle:ctx.t.missing,missing:true});
    const album = ctx.albums[i];
    res.render('album',{...ctx,album,previous:ctx.albums[i-1] || null,nextRecord:ctx.albums[i+1] || null,pageKey:'detail',pageTitle:album.title+' — '+album.artist});
  }));
  router.get('/shortlist',services.auth.optionalAuth,handle(async (req,res) => {
    const ctx = await publicContext(services);
    res.render('shortlist',{...ctx,pageKey:'shortlist',pageTitle:ctx.t.shortlist});
  }));
  router.get('/admin',adminPage,handle(async (req,res) => {
    if (!services.admin.isAdmin(req)) return res.redirect(req.tenantPath('/admin/login'));
    const recent = await db.all('SELECT id,title,artist,catalogue_id,updated_at FROM albums ORDER BY updated_at DESC,id DESC LIMIT 5');
    res.render('admin',{modules,stats:await stats(services),recent,active:'dashboard',adminUser:services.config.ownerName || 'Club owner'});
  }));
  router.get('/api/admin/stats',handle(async (req,res) => res.json(await stats(services))));
  router.get('/api/admin/submissions',handle(async (req,res) => res.json({submissions:[]})));
  router.get('/api/admin/modules',handle(async (req,res) => res.json(modules)));
  for (const mod of modules) {
    const path = '/api/admin/'+mod.key;
    router.get('/admin/'+mod.key,adminPage,handle(async (req,res) => {
      res.render('admin-'+mod.key,{modules,mod,items:await list(db,mod),active:mod.key,adminUser:services.config.ownerName || 'Club owner'});
    }));
    router.get(path,handle(async (req,res) => res.json({[mod.key]:await list(db,mod)})));
    router.post(path,handle(async (req,res) => {
      const row = await save(db,mod,validate(mod,req.body || {}));
      res.status(201).json({[mod.singular]:row});
    }));
    router.put(path+'/:id',handle(async (req,res) => {
      const id = Number(req.params.id);
      if (!Number.isSafeInteger(id) || id<1 || id>2147483647) invalid('Choose an existing entry.');
      const current = await db.get('SELECT * FROM '+mod.key+' WHERE id=$1',[id]);
      if (!current) return res.status(404).json({error:'This entry no longer exists.'});
      const row = await save(db,mod,validate(mod,req.body || {},current),id);
      if (!row) return res.status(404).json({error:'This entry no longer exists.'});
      res.json({[mod.singular]:row});
    }));
    router.delete(path+'/:id',handle(async (req,res) => {
      const id = Number(req.params.id);
      if (!Number.isSafeInteger(id) || id<1 || id>2147483647) invalid('Choose an existing entry.');
      const row = await db.get('DELETE FROM '+mod.key+' WHERE id=$1 RETURNING id',[id]);
      if (!row) return res.status(404).json({error:'This entry no longer exists.'});
      res.json({deleted:row.id});
    }));
  }
  async function settingsMap() {
    const rows = await db.all('SELECT key,value FROM admin_settings');
    return Object.fromEntries(rows.map(r => [r.key,r.value]));
  }
  router.get('/admin/settings',adminPage,handle(async (req,res) => res.render('admin-settings',{modules,fields:settingsFields,items:await settingsMap(),active:'settings',adminUser:services.config.ownerName || 'Club owner'})));
  router.get('/api/admin/settings',handle(async (req,res) => res.json(await settingsMap())));
  router.put('/api/admin/settings',handle(async (req,res) => {
    const {key,value} = req.body || {};
    const field = settingsFields.find(f => f.name === key);
    if (!field && !/^text_[a-z0-9_:-]{1,64}_en$/.test(key || '') && !['contact_email','contact_phone','business_address'].includes(key)) invalid('Choose an editable club setting.');
    if (typeof value !== 'string' || value.length>4000 || (field?.required && !value.trim())) invalid('Enter a valid value of up to 4000 characters.');
    if (field?.type === 'image') imageValue(value.trim());
    await db.run('INSERT INTO admin_settings (key,value) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value,updated_at=NOW()',[key,value.trim()]);
    if (key === '_p_hero_image_url') await db.run("UPDATE albums SET image_url=$1,updated_at=NOW() WHERE catalogue_id='LL01'",[value.trim()]);
    res.json({key,value:value.trim()});
  }));
  router.post('/api/admin/upload',handle(async (req,res) => {
    const data = req.body?.data;
    if (typeof data !== 'string' || data.length>2800000 || !/^data:image\/(png|jpeg|webp);base64,[a-z\d+/=]+$/i.test(data)) invalid('Choose a PNG, JPEG or WebP image smaller than 2 MB.');
    if (typeof services.media?.uploader?.upload !== 'function') return res.status(503).json({error:'Image storage is unavailable. Paste an HTTPS artwork address instead.'});
    try {
      const result = await services.media.uploader.upload(data,{folder:'record-sleeves',allowed_formats:['png','jpeg','jpg','webp']});
      res.json({imageUrl:imageValue(result.secure_url)});
    } catch { res.status(502).json({error:'The image was not uploaded. Try a smaller image or paste its HTTPS address.'}); }
  }));
  router.post('/api/admin/generate-image',handle(async (req,res) => {
    const prompt = String(req.body?.prompt || '').trim();
    if (!prompt || prompt.length>1200) invalid('Describe the artwork in 1 to 1200 characters.');
    try {
      const imageUrl = await services.ai.generateImage(prompt+'. Square flat printed record-sleeve artwork. No text overlays.',{aspectRatio:'1:1'});
      if (!imageUrl) throw new Error('No image');
      res.json({imageUrl:imageValue(imageUrl)});
    } catch { res.status(503).json({error:'Artwork could not be generated. Try again later or upload your own scan.'}); }
  }));
  router.use(function(req,res,next) {
    if (req.path.startsWith('/api/') || req.path.startsWith('/admin/api/')) return res.status(404).json({error:'This endpoint does not exist.'});
    // Let the platform handle remaining admin and asset paths.
    if (req.path === '/admin' || req.path.startsWith('/admin/') || req.method !== 'GET' || req.path.includes('.')) return next();
    res.redirect(req.tenantPath('/'));
  });



// Auto-injected admin page routes for orphaned views
router.get('/admin/albums', async function(req, res) {
  if (!services.admin.isAdmin(req)) return res.redirect('.');
  var items = await db.all('SELECT * FROM albums ORDER BY created_at DESC');
  res.render('admin-albums', { items: items });
});
router.get('/admin/error', async function(req, res) {
  if (!services.admin.isAdmin(req)) return res.redirect('.');
  var items = await db.all('SELECT * FROM error ORDER BY created_at DESC');
  res.render('admin-error', { items: items });
});
router.get('/admin/posts', async function(req, res) {
  if (!services.admin.isAdmin(req)) return res.redirect('.');
  var items = await db.all('SELECT * FROM posts ORDER BY created_at DESC');
  res.render('admin-posts', { items: items });
});
  // Catch-all: redirect unknown GET routes to PWA home (prevents "Cannot GET" errors)
  // Only matches GET requests — POST/PUT/DELETE API endpoints are unaffected

// ========== ADMIN BACKEND PAGE ROUTES (auto-injected fallback) ==========
function requireAdmin(req, res, next) {
  if (req.query.admin_token) {
    try {
      var jwt = require('jsonwebtoken');
      var payload = jwt.verify(req.query.admin_token, services.jwtSecret);
      if (payload.admin === true && payload.slug === 'loopline-listening-club') {
        // Set self-verifying JWT cookie — works across all replicas without Redis
        try {
          var adminJwt = jwt.sign({ admin: true, slug: 'loopline-listening-club', userId: payload.userId || 0 }, services.jwtSecret, { expiresIn: '24h' });
          res.cookie('pwa_admin_loopline-listening-club', adminJwt, {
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
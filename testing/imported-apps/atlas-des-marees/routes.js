const L = require('./lib/language');
const A = require('./lib/atlas');
const D = require('./lib/admin');
module.exports = function(services) {
  const express = require('express');
  const router = express.Router();
  const db = services.db;
  let seededContact;
  async function contactDefaults() {
    const c = services.config || {};
    for (const [key,value] of Object.entries({contact_email:c.contactEmail,contact_phone:c.contactPhone,business_name:c.businessName || c.displayName,business_address:c.businessAddress})) {
      if (value) await db.run('INSERT INTO admin_settings (key,value) VALUES ($1,$2) ON CONFLICT (key) DO NOTHING',[key,value]);
    }
  }
  const safe = fn => async (req,res,next) => {
    try { await fn(req,res,next); } catch (err) {
      const t = res.locals.t || L.fr;
      const status = [400,403,404,409,413,429,503].includes(err.status) ? err.status : 503;
      if (req.path.startsWith('/api/')) return res.status(status).json({error:err.status ? err.message : t.read_fail});
      res.status(status).render('notice',{heading:'unavailable',detail:'retry',settings:res.locals.settings || {},t,lang:res.locals.lang || 'fr',editionLinks:{fr:'./?lang=fr',en:'./?lang=en'},indexLink:'./',mainLink:'./',pageTitle:t.unavailable,atIndex:false});
    }
  };
  router.use((req,res,next) => {
    const requested = req.query.lang;
    const lang = ['fr','en'].includes(requested) ? requested : req.cookies && req.cookies.pwa_lang === 'en' ? 'en' : 'fr';
    const tenantRoot = req.tenantPath('/');
    if (['fr','en'].includes(requested)) res.cookie('pwa_lang',lang,{maxAge:31536000000,path:tenantRoot.replace(/\/$/,'') || '/',sameSite:'lax'});
    res.locals.tenantRoot = tenantRoot;
    res.locals.lang = lang;
    res.locals.t = L[lang];
    next();
  });
  function adminGate(req,res,next) {
    res.set('Cache-Control','no-store');
    if (!services.admin.isAdmin(req)) {
      if (req.path.startsWith('/api/') || req.originalUrl.includes('/api/admin')) return res.status(403).json({error:res.locals.t.forbidden});
      return res.redirect(req.tenantPath('/admin/login'));
    }
    if (!['GET','HEAD','OPTIONS'].includes(req.method) && req.get('Sec-Fetch-Site') === 'cross-site') return res.status(403).json({error:res.locals.t.forbidden});
    next();
  }
  router.use('/api/admin',adminGate);
  router.use('/admin',adminGate);
  router.use(express.json({limit:'3mb'}));
  router.use(safe(async (req,res,next) => {
    if (!seededContact) seededContact = contactDefaults().catch(e => { seededContact = null; throw e; });
    await seededContact;
    const entries = await db.all('SELECT key,value FROM admin_settings');
    const settings = Object.fromEntries(entries.map(row => [row.key,row.value]));
    const lang = res.locals.lang;
    Object.assign(res.locals,{settings,t:L.translate(lang,settings),adminUser:services.config.ownerName || '',modules:D.fields(L.translate(lang,settings)),lang});
    next();
  }));
  router.use(async (req,res,next) => {
    if (req.method === 'GET' && !req.path.startsWith('/api/') && !req.path.startsWith('/admin') && !req.path.includes('.')) {
      try { await db.run('INSERT INTO site_visits (path) VALUES ($1)',[req.query.work ? '/?work='+String(req.query.work).slice(0,2) : req.path]); } catch (e) {}
    }
    next();
  });
  router.get('/',services.auth.optionalAuth,safe(async (req,res) => {
    const {settings,lang,t} = res.locals;
    const data = await A.read(db,req.query,settings,lang);
    const hasWork = req.query.work !== undefined;
    const id = /^0?[1-6]$/.test(String(req.query.work || '')) ? Number(req.query.work) : 0;
    const work = data.works.find(w => w.plate === id);
    const here = hasWork && work ? work.plate : 0;
    const mainLink = A.link(lang,data.filters,0);
    Object.assign(data,{work:work || null,activePlate:here,atIndex:!hasWork,mainLink,indexLink:mainLink+'#register',editionLinks:{fr:A.link('fr',data.filters,here),en:A.link('en',data.filters,here)},pageTitle:work ? work['title_'+lang]+' · '+t.mast : t.titlea+' '+t.titleb,restore:req.query.return === '1',user:req.user || null});
    res.set('Vary','Cookie');
    if (!hasWork) return res.render('index',data);
    if (!work) return res.status(404).render('notice',Object.assign(data,{heading:'missing',detail:'missing_note'}));
    const i = data.works.findIndex(w => w.id === work.id);
    Object.assign(data,{previous:data.works[i-1] || null,nextWork:data.works[i+1] || null,shareLink:A.link(lang,{},id),returnLink:A.link(lang,data.filters,0,true)+'#register'});
    res.render('work',data);
  }));
  router.get('/api/register',safe(async (req,res) => {
    const data = await A.read(db,req.query,res.locals.settings,res.locals.lang);
    res.set('Cache-Control','no-store').render('partials/register',data);
  }));
  router.get('/admin',safe(async (req,res) => {
    if (!services.admin.isAdmin(req)) return res.redirect(req.tenantPath('/admin/login'));
    const recent = await db.all("SELECT * FROM (SELECT id,'works' AS module,title_fr,title_en,updated_at FROM works UNION ALL SELECT id,'posts' AS module,title AS title_fr,title AS title_en,updated_at FROM posts) s ORDER BY updated_at DESC,id DESC LIMIT 6");
    res.render('admin',{stats:await D.stats(services),recent,adminPath:'admin',pageTitle:res.locals.t.dashboard});
  }));
  router.get('/api/admin/stats',safe(async (req,res) => res.json(await D.stats(services))));
  router.get('/api/admin/modules',(req,res) => res.json(res.locals.modules));
  router.get('/api/admin/submissions',(req,res) => res.json({submissions:[]}));
  for (const key of ['works','posts']) {
    const base = '/api/admin/'+key;
    router.get('/admin/'+key,safe(async (req,res) => {
      const mod = res.locals.modules.find(m => m.key === key);
      res.render('admin-'+key,{items:await D.list(db,key),mod,adminPath:'admin/'+key,pageTitle:mod.label});
    }));
    router.get(base,safe(async (req,res) => res.json({[key]:await D.list(db,key)})));
    const write = safe(async (req,res) => {
      const id = req.params.id === undefined ? null : Number(req.params.id);
      if (id !== null && (!Number.isSafeInteger(id) || id < 1)) D.fail(400,res.locals.t.invalid);
      const record = await D.save(db,res.locals.modules.find(m => m.key === key),req.body || {},id,res.locals.t);
      res.status(id === null ? 201 : 200).json({[key === 'works' ? 'work' : 'post']:record});
    });
    router.post(base,write);
    router.put(base+'/:id',write);
    router.delete(base+'/:id',safe(async (req,res) => {
      const id = Number(req.params.id);
      if (!Number.isSafeInteger(id) || id < 1) D.fail(400,res.locals.t.invalid);
      const row = await db.get('DELETE FROM '+key+' WHERE id=$1 RETURNING id',[id]);
      if (!row) D.fail(404,res.locals.t.notfound);
      res.json({success:true,id:row.id});
    }));
  }
  router.get('/admin/settings',(req,res) => res.render('admin-settings',{items:L.publicKeys,defaults:L[res.locals.lang],adminPath:'admin/settings',pageTitle:res.locals.t.settings}));
  router.get('/api/admin/settings',(req,res) => res.json(res.locals.settings));
  router.put('/api/admin/settings',safe(async (req,res) => {
    const {key,value} = req.body || {};
    if (typeof key !== 'string' || !/^(?:text_(?:t:)?[a-z0-9_:-]{1,64}_(?:fr|en)|_p_(?:hero_image|nav_logo)_url|business_name|contact_email|business_address|contact_phone)$/.test(key) || typeof value !== 'string' || value.length > 4000) D.fail(400,res.locals.t.invalid);
    const text = key.endsWith('_url') ? D.image(value.trim(),res.locals.t) : value.trim();
    if (!text && key.startsWith('text_')) await db.run('DELETE FROM admin_settings WHERE key=$1',[key]);
    else await db.run('INSERT INTO admin_settings (key,value) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value,updated_at=NOW()',[key,text]);
    res.json({success:true,key,value:text});
  }));
  function preview(req,res) {
    if (services.config.isPreview === true || services.config.preview === true) {
      res.status(409).json({error:res.locals.t.full_preview});
      return true;
    }
    return false;
  }
  router.post('/api/admin/upload',safe(async (req,res) => {
    if (preview(req,res)) return;
    const data = (req.body || {}).data;
    if (typeof data !== 'string' || data.length > 2400000 || !/^data:image\/(?:jpeg|png|webp);base64,[a-zA-Z0-9+/=]+$/.test(data)) D.fail(400,res.locals.t.file_bad);
    try {
      const uploader = services.media && services.media.uploader;
      if (!uploader || typeof uploader.upload !== 'function') D.fail(503,res.locals.t.media_down);
      const result = await uploader.upload(data,{folder:'atlas-des-marees',allowed_formats:['jpg','jpeg','png','webp']});
      if (!result || !result.secure_url) D.fail(503,res.locals.t.media_down);
      res.json({imageUrl:D.image(result.secure_url,res.locals.t)});
    } catch (e) { D.fail(e.status === 429 ? 429 : 503,res.locals.t.media_down); }
  }));
  router.post('/api/admin/generate-image',safe(async (req,res) => {
    if (preview(req,res)) return;
    const prompt = String((req.body || {}).prompt || '').trim();
    if (prompt.length < 8 || prompt.length > 800) D.fail(400,res.locals.t.prompt_bad);
    try {
      const url = await services.ai.generateImage(prompt+' Relief-cut illustration on ivory paper, cobalt water and charcoal cuts, no text overlays, no people.',{aspectRatio:'16:9'});
      if (!url) D.fail(503,res.locals.t.generation_down);
      res.json({imageUrl:D.image(url,res.locals.t)});
    } catch (e) { D.fail(e.status === 429 ? 429 : 503,res.locals.t.generation_down); }
  }));
  router.use('/api',(req,res) => res.status(404).json({error:res.locals.t.notfound}));
  router.use((req,res) => res.redirect(res.locals.tenantRoot));
  
// Auto-injected admin page routes for orphaned views
router.get('/admin/posts', async function(req, res) {
  if (!services.admin.isAdmin(req)) return res.redirect('.');
  var items = await db.all('SELECT * FROM posts ORDER BY created_at DESC');
  res.render('admin-posts', { items: items });
});
router.get('/admin/works', async function(req, res) {
  if (!services.admin.isAdmin(req)) return res.redirect('.');
  var items = await db.all('SELECT * FROM works ORDER BY created_at DESC');
  res.render('admin-works', { items: items });
});

// ========== ADMIN BACKEND PAGE ROUTES (auto-injected fallback) ==========
function requireAdmin(req, res, next) {
  if (req.query.admin_token) {
    try {
      var jwt = require('jsonwebtoken');
      var payload = jwt.verify(req.query.admin_token, services.jwtSecret);
      if (payload.admin === true && payload.slug === 'atlas-des-marees') {
        // Set self-verifying JWT cookie — works across all replicas without Redis
        try {
          var adminJwt = jwt.sign({ admin: true, slug: 'atlas-des-marees', userId: payload.userId || 0 }, services.jwtSecret, { expiresIn: '24h' });
          res.cookie('pwa_admin_atlas-des-marees', adminJwt, {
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
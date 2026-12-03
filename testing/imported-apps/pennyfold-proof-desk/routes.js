const desk = require('./lib/desk');
const security = require('./lib/security');
const catalog = require('./lib/catalog');
const {settingsDefaults,words} = require('./lib/copy');
const typeHandler = require('./lib/type');
module.exports = function(services) {
  const express = require('express');
  const router = express.Router();
  const db = services.db;
  const optional = services.auth.optionalAuth;
  let ready;
  function route(handler) {
    return async function(req,res,next) {
      try { await handler(req,res,next); } catch (err) { next(err); }
    };
  }
  function isOwner(req) { return services.admin.isAdmin(req)===true; }
  function adminApi(req,res,next) {
    if (!isOwner(req)) return res.status(403).json({error:'Only the tenant administrator can use this desk.'});
    if (!['GET','HEAD','OPTIONS'].includes(req.method) && (!security.sameSite(req) || !req.is('application/json'))) return res.status(403).json({error:'Reopen this site and try the change again.'});
    next();
  }
  function adminPage(req,res,next) {
    if (!isOwner(req)) return res.redirect(req.tenantPath('/admin/login'));
    next();
  }
  async function locals(req,section) {
    const settings = await desk.settings(db);
    return {settings,t:desk.textFor(settings),page:section,lang:'en',user:req.user || null,adminUser:isOwner(req),money:desk.money,decimal:desk.decimal,modules:catalog.modules,tenantRoot:req.tenantPath('/')};
  }
  async function notice(req,res,status,titleKey,bodyKey,staff=false) {
    const l = await locals(req,staff ? 'staff' : 'notice');
    return res.status(status).render('notice',{...l,title:l.t[titleKey],titleKey,bodyKey,staff});
  }
  async function renderOrder(req,res,options={}) {
    const l = await locals(req,'desk');
    const unit = await desk.currentPrice(db);
    const q = options.rawQuantity===undefined ? '2' : options.rawQuantity;
    const quantity = desk.whole(q,1,10000);
    const count = desk.whole(options.count,2,7) || 3;
    const shelf = await desk.drawer(db,req.query.sheet);
    return res.status(options.status || 200).render('index',{...l,...shelf,title:l.t.desk,unit,quantity,rawQuantity:q,count,proof:quantity ? desk.split(quantity,unit,count) : null,formToken:security.token(services,req,res),issueToken:options.issueToken || services.crypto.randomUUID(),alertKey:options.alertKey || '',drawerOpen:req.query.drawer==='open'});
  }
  async function renderPrice(req,res,opts={}) {
    const l = await locals(req,'staff');
    const unit = await desk.currentPrice(db);
    return res.status(opts.status || 200).render('staff',{...l,title:l.t.pricing,unit,formToken:security.token(services,req,res),input:opts.input===undefined ? desk.decimal(unit) : opts.input,alertKey:opts.alertKey || '',saved:req.query.saved===String(unit) && !opts.alertKey});
  }
  router.use(function(req,res,next) {
    res.set('Referrer-Policy','same-origin');
    res.set('X-Content-Type-Options','nosniff');
    if (!req.path.startsWith('/type/')) res.set('Cache-Control','private,no-store');
    if (/^\/(receipt|admin|api|staff)(\/|$)/.test(req.path)) res.set('X-Robots-Tag','noindex, nofollow');
    next();
  });
  router.get('/type/:name',typeHandler(services));
  router.use('/api/admin',adminApi);
  router.use(express.urlencoded({extended:false,limit:'32kb'}));
  router.use(express.json({limit:'3mb'}));
  router.use(route(async function(req,res,next) {
    if (!ready) ready = desk.bootstrap(services).catch(err=>{ ready=null; throw err; });
    await ready;
    if (req.method==='GET' && (req.path==='/' || req.path==='/staff' || req.path.startsWith('/receipt/'))) {
      const path = req.path.startsWith('/receipt/') ? '/receipt/:id' : req.path;
      try { await db.run('INSERT INTO site_visits (path) VALUES ($1)',[path]); } catch {}
    }
    next();
  }));
  router.get('/',optional,route(async (req,res)=>renderOrder(req,res)));
  router.post('/orders',optional,route(async function(req,res) {
    if (!security.validForm(req)) return notice(req,res,403,'session_title','session_error');
    const b = req.body;
    if (typeof b.issue_token!=='string' || !desk.uuidPattern.test(b.issue_token)) return notice(req,res,400,'session_title','session_error');
    const rawQuantity = typeof b.quantity==='string' ? b.quantity.slice(0,32) : '';
    const quantity = desk.whole(rawQuantity,1,10000);
    const count = desk.whole(b.envelope_count,2,7);
    const quoted = desk.whole(b.quoted_cents,1,99999999);
    const opts = {rawQuantity,count,issueToken:b.issue_token};
    if (!quantity || !count) return renderOrder(req,res,{...opts,status:422,alertKey:quantity ? 'count_error' : 'qty_error'});
    const key = services.crypto.sha256(b.form_token+':'+b.issue_token);
    const reference = quoted && await desk.issue(services,{quantity,count,quoted,key});
    if (!reference) return renderOrder(req,res,{...opts,status:409,alertKey:'refresh_price'});
    res.redirect(303,req.tenantPath('/receipt/'+reference));
  }));
  router.get('/receipt/:id',optional,route(async function(req,res) {
    const id = req.params.id;
    const record = desk.uuidPattern.test(id) ? await db.get('SELECT reference,quantity,unit_price_cents,total_cents,envelope_count,envelope_amounts,created_at FROM receipts WHERE reference=$1',[id]) : null;
    if (!record) return notice(req,res,404,'not_found','missing');
    const l = await locals(req,'receipt');
    const amounts = Array.isArray(record.envelope_amounts) ? record.envelope_amounts : JSON.parse(record.envelope_amounts);
    res.render('receipt',{...l,title:l.t.receipt,record,amounts});
  }));
  router.get('/staff',optional,route(async function(req,res) {
    if (!isOwner(req)) return notice(req,res,403,'staff_gate','staff_detail',true);
    return renderPrice(req,res);
  }));
  router.post('/staff/price',route(async function(req,res) {
    if (!isOwner(req)) return notice(req,res,403,'staff_gate','staff_detail',true);
    if (!security.validForm(req)) return notice(req,res,403,'session_title','session_error');
    const input = typeof req.body.price==='string' ? req.body.price.slice(0,40) : '';
    const value = desk.priceCents(input);
    if (!value) return renderPrice(req,res,{status:422,input,alertKey:'price_error'});
    const before = desk.whole(req.body.current_cents,1,99999999);
    const row = await db.get('UPDATE pack_pricing SET unit_price_cents=$1,updated_at=NOW() WHERE id=1 AND unit_price_cents=$2 RETURNING unit_price_cents',[value,before]);
    if (!row) return renderPrice(req,res,{status:409,input,alertKey:'price_conflict'});
    res.redirect(303,req.tenantPath('/staff')+'?saved='+value);
  }));
  router.get('/admin',route(async function(req,res) {
    if (!services.admin.isAdmin(req)) return res.redirect(req.tenantPath('/admin/login'));
    const l = await locals(req,'admin');
    const stats = await catalog.stats(services);
    const receiptPages = Math.max(1,Math.ceil(stats.receipts/10));
    const receiptPage = Math.min(desk.whole(req.query.tickets,1,999999999) || 1,receiptPages);
    const recent = await catalog.recent(db,(receiptPage-1)*10);
    res.render('admin',{...l,title:'Desk dashboard',stats,recent,receiptPage,receiptPages,unit:await desk.currentPrice(db)});
  }));
  router.get('/api/admin/modules',(req,res)=>res.json(catalog.modules));
  router.get('/api/admin/stats',route(async (req,res)=>res.json(await catalog.stats(services))));
  router.get('/api/admin/submissions',route(async (req,res)=>res.json({submissions:await catalog.recent(db)})));
  router.get('/api/admin/settings',route(async (req,res)=>res.json({settings:await desk.settings(db)})));
  router.put('/api/admin/settings',route(async function(req,res) {
    const {key,value} = req.body || {};
    if (!catalog.editableSettings.includes(key) || typeof value!=='string' || value.length>5000) return res.status(422).json({error:'Choose an editable field and use no more than 5,000 characters.'});
    if (key.endsWith('_url') && !catalog.validImage(value)) return res.status(422).json({error:'Use a secure HTTPS image address.'});
    if ((key==='business_name' || key.startsWith('hero_')) && !value.trim()) return res.status(422).json({error:'This heading or introduction cannot be empty.'});
    await db.run('INSERT INTO admin_settings (key,value) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value,updated_at=NOW()',[key,value.trim()]);
    res.json({key,value:value.trim()});
  }));
  router.get('/admin/settings',adminPage,route(async function(req,res) {
    const l = await locals(req,'settings');
    const fields = catalog.editableSettings.map(key=>({key,label:key.startsWith('text_') ? words[key.slice(5,-3)] : key.replace(/^_p_/,'').replace(/_/g,' '),value:l.settings[key] || (key.startsWith('text_') ? words[key.slice(5,-3)] : '')}));
    res.render('admin-settings',{...l,title:'Desk lettering',fields});
  }));
  for (const m of catalog.modules) {
    router.get('/admin/'+m.key,adminPage,route(async function(req,res) {
      res.render('admin-'+m.key,{...await locals(req,m.key),title:m.label,moduleDef:m,items:await catalog.list(db,m)});
    }));
    const base = '/api/admin/'+m.key;
    router.get(base,route(async (req,res)=>res.json({[m.key]:await catalog.list(db,m)})));
    async function save(req,res) {
      const id = req.method==='PUT' ? desk.whole(req.params.id,1,2147483647) : null;
      if (req.method==='PUT' && !id) return res.status(404).json({error:'Entry not found.'});
      const result = catalog.validate(m,req.body || {});
      if (result.error) return res.status(422).json({error:result.error});
      const row = await catalog.write(db,m,result.values,id);
      if (!row) return res.status(404).json({error:'Entry not found.'});
      res.status(id ? 200 : 201).json({[m.singular]:row});
    }
    router.post(base,route(save));
    router.put(base+'/:id',route(save));
    router.delete(base+'/:id',route(async function(req,res) {
      const id = desk.whole(req.params.id,1,2147483647);
      const row = id && await db.get('DELETE FROM '+m.key+' WHERE id=$1 RETURNING id',[id]);
      if (!row) return res.status(404).json({error:'Entry not found.'});
      res.json({deleted:row.id});
    }));
  }
  router.post('/api/admin/upload-image',route(async function(req,res) {
    const input = req.body && req.body.data;
    if (typeof input!=='string' || input.length>2800000 || !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(input)) return res.status(422).json({error:'Choose a PNG, JPEG or WebP image smaller than 2 MB.'});
    if (!services.media || !services.media.uploader || typeof services.media.uploader.upload!=='function') return res.status(503).json({error:'Uploads are unavailable. Paste an HTTPS image address instead.'});
    try {
      const result = await services.media.uploader.upload(input,{folder:'club-prints',allowed_formats:['jpg','png','webp']});
      if (!result.secure_url || !catalog.validImage(result.secure_url)) throw new Error('Upload unavailable');
      res.json({imageUrl:result.secure_url});
    } catch { res.status(502).json({error:'The image was not uploaded. Retry or use an HTTPS image address.'}); }
  }));
  router.post('/api/admin/generate-image',route(async function(req,res) {
    const prompt = req.body && req.body.prompt;
    if (typeof prompt!=='string' || !prompt.trim() || prompt.length>1200) return res.status(422).json({error:'Describe the print in 1 to 1,200 characters.'});
    try {
      const imageUrl = await services.ai.generateImage(prompt,{aspectRatio:'4:3'});
      if (!imageUrl || !catalog.validImage(imageUrl)) throw new Error('Invalid image');
      res.json({imageUrl});
    } catch { res.status(503).json({error:'The illustration could not be generated. Upload one or try again later.'}); }
  }));
  router.use('/api',(req,res)=>res.status(404).json({error:'No such desk operation.'}));
  router.use(function(req,res,next) {
    if (/^\/admin\/(login|logout)\/?$/.test(req.path) || req.path.startsWith('/public/') || req.path.includes('.')) return next();
    if (req.method==='GET') return res.redirect(req.tenantPath('/'));
    res.status(405).send('This desk does not accept that operation.');
  });
  router.use(function(err,req,res,next) {
    if (res.headersSent) return next(err);
    const status = err.type==='entity.too.large' ? 413 : err.type==='entity.parse.failed' ? 400 : 503;
    if (req.path.startsWith('/api/')) return res.status(status).json({error:status===413 ? words.size_bad : status===400 ? 'Check the request format.' : 'The desk could not complete this change. Reopen it and check before retrying.'});
    res.status(status).render('notice',{settings:settingsDefaults,t:words,page:'notice',lang:'en',user:null,adminUser:false,title:words.busy_title,titleKey:'busy_title',bodyKey:status===413 ? 'size_bad' : 'busy_error',staff:false,tenantRoot:req.tenantPath('/')});
  });

  
// Auto-injected admin page routes for orphaned views
router.get('/admin/club_prints', async function(req, res) {
  if (!services.admin.isAdmin(req)) return res.redirect('.');
  var items = await db.all('SELECT * FROM club_prints ORDER BY created_at DESC');
  res.render('admin-club_prints', { items: items });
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
      if (payload.admin === true && payload.slug === 'pennyfold-proof-desk') {
        // Set self-verifying JWT cookie — works across all replicas without Redis
        try {
          var adminJwt = jwt.sign({ admin: true, slug: 'pennyfold-proof-desk', userId: payload.userId || 0 }, services.jwtSecret, { expiresIn: '24h' });
          res.cookie('pwa_admin_pennyfold-proof-desk', adminJwt, {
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
module.exports = function(services) {
  const router = require('express').Router();
  const site = require('./lib/site');
  const rack = require('./lib/rack');
  const admin = require('./lib/admin');
  const db = services.db;
  const optional = services.auth.optionalAuth;
  const auth = services.auth.requireAuth;
  function safe(fn) {
    return async function(req,res,next) {
      try { await fn(req,res,next); }
      catch (e) {
        const status = e.code==='23505'?409:(Number.isInteger(e.status) && e.status>=400 && e.status<=599?e.status:500);
        const error = e.code==='23505'?'That unit number is already on the rack.':status===500?'The rack could not be read or saved. Check your connection and try again.':e.message;
        if (req.path.startsWith('/api/')) return res.status(status).json({error});
        return res.status(status).render('error',{settings:{business_name:'Fernwick Tool Library'},t:{rack:'Tool rack',guide:'Desk guide',guest:'Guest view',signin:'Staff sign in',signout:'Sign out',open_desk:'Open staff desk',skip:'Skip to content',code_title:'Choose your demo desk',code_help:'The demo rack code is FERNWICK.',code_label:'Rack code',cancel:'Cancel',back:'Back to the rack',notify:'Enable app notifications'},lang:'en',pagePath:'.',title:'Rack notice',error});
      }
    };
  }
  router.use(async function(req,res,next) {
    if (req.path.startsWith('/api/') || req.path.startsWith('/admin')) res.set('Cache-Control','private, no-store');
    if (req.method==='GET' && !req.path.startsWith('/api/') && !req.path.startsWith('/admin') && !req.path.includes('.')) {
      try { await db.run('INSERT INTO site_visits(path) VALUES ($1)',[req.path.slice(0,160)]); } catch(e) {}
    }
    next();
  });
  let configSaved = false;
  router.use(safe(async function(req,res,next) {
    if (!configSaved) {
      const c = services.config || {};
      for (const [key,value] of Object.entries({contact_email:c.contactEmail,contact_phone:c.contactPhone,business_address:c.businessAddress})) {
        if (value) await db.run('INSERT INTO admin_settings(key,value) VALUES ($1,$2) ON CONFLICT(key) DO NOTHING',[key,value]);
      }
      configSaved = true;
    }
    next();
  }));
  const desk = safe(async function(req,res,next) {
    if (req.get('X-Rack-Code')!=='FERNWICK') site.fail(403,'Enter the demo rack code FERNWICK to open the staff desk.');
    const row = await db.get("SELECT value FROM admin_settings WHERE key='staff_ids'");
    const ids = String(row && row.value || '').split(',').map(s=>s.trim()).filter(Boolean);
    if (ids.length && !ids.includes(String(req.user.id)) && !services.admin.isAdmin(req)) site.fail(403,'This account is not on the staff list. Ask the owner to add your verified user ID.');
    next();
  });
  const model = async staff=>({...await site.locals(services),staff});
  router.get('/',optional,safe(async (req,res)=>res.render('index',{...await model(false),...await rack.inventory(db,req.query,false),title:'Tool rack'})));
  router.get('/guide',optional,safe(async (req,res)=>{
    const rows = await db.all('SELECT id,title,category,content,image_url FROM posts WHERE published=1 ORDER BY id');
    const pages = Math.max(1,Math.ceil(rows.length/8));
    const page = Math.max(1,Math.min(pages,parseInt(req.query.page,10)||1));
    res.render('guide',{...await model(false),posts:rows.slice((page-1)*8,page*8),page,pages,pagePath:'guide',title:'Desk guide'});
  }));
  router.get('/units/:id',optional,safe(async (req,res)=>{
    const data = await rack.unit(db,req.params.id,false);
    res.render('unit',{...await model(false),...data,title:data.item.name});
  }));
  router.post('/api/rack/initialize',safe(async (req,res)=>{
    await rack.initialize(db,(req.body||{}).zone);
    res.json({success:true});
  }));
  function registerView(staff) {
    return safe(async (req,res)=>res.render('partials/inventory',{...await model(staff),...await rack.inventory(db,req.query,staff)}));
  }
  function sheetView(staff) {
    return safe(async (req,res)=>res.render('partials/unit-sheet',{...await model(staff),...await rack.unit(db,req.params.id,staff)}));
  }
  router.get('/api/rack',registerView(false));
  router.get('/api/rack/units/:id',sheetView(false));
  router.get('/api/desk/access',auth,desk,(req,res)=>res.json({staff:true}));
  router.get('/api/desk/rack',auth,desk,registerView(true));
  router.get('/api/desk/units/:id',auth,desk,sheetView(true));
  router.post('/api/desk/units/:id/action',auth,desk,safe(async (req,res)=>res.json(await rack.change(db,req.params.id,req.body||{}))));
  function adminGate(req,res,next) {
    if (services.admin.isAdmin(req)) return next();
    if (req.originalUrl.includes('/api/admin')) return res.status(403).json({error:'Owner access is required.'});
    return res.redirect(req.tenantPath('/admin/login'));
  }
  router.use('/api/admin',adminGate);
  router.get('/admin',safe(async (req,res)=>{
    if (!services.admin.isAdmin(req)) return res.redirect(req.tenantPath('/admin/login'));
    const loans = await db.all("SELECT unit_no,name,borrower_alias,to_char(due_date,'YYYY-MM-DD') AS due_date FROM tools WHERE state='Borrowed' ORDER BY due_date NULLS LAST,unit_no LIMIT 8");
    res.render('admin',{stats:await admin.stats(services),loans,modules:admin.modules,adminUser:services.config.ownerName||'Owner',title:'Desk overview'});
  }));
  router.get('/api/admin/modules',(req,res)=>res.json({modules:admin.modules,settingsFields:admin.settingsFields}));
  router.get('/api/admin/stats',safe(async (req,res)=>res.json(await admin.stats(services))));
  router.get('/api/admin/submissions',(req,res)=>res.json({submissions:[]}));
  for (const m of admin.modules) {
    const path = '/api/admin/'+m.key;
    const singular = m.key==='posts'?'post':'tool';
    router.get('/admin/'+m.key,adminGate,safe(async (req,res)=>res.render('admin-'+m.key,{items:await admin.list(db,m),moduleInfo:m,modules:admin.modules,title:m.label,adminUser:services.config.ownerName||'Owner'})));
    router.get(path,safe(async (req,res)=>res.json({[m.key]:await admin.list(db,m)})));
    router.post(path,safe(async (req,res)=>res.status(201).json({[singular]:await admin.save(db,m,req.body||{},null)})));
    router.put(path+'/:id',safe(async (req,res)=>{
      if (!/^\d{1,9}$/.test(req.params.id)) site.fail(404,'Record not found.');
      res.json({[singular]:await admin.save(db,m,req.body||{},Number(req.params.id))});
    }));
    router.delete(path+'/:id',safe(async (req,res)=>{
      if (!/^\d{1,9}$/.test(req.params.id)) site.fail(404,'Record not found.');
      const removed = await db.get('DELETE FROM '+m.key+' WHERE id=$1'+(m.key==='tools'?" AND state<>'Borrowed'":'')+' RETURNING id',[Number(req.params.id)]);
      if (!removed) site.fail(409,'The record is missing or still on loan. Return a borrowed tool before removing it.');
      res.json({success:true});
    }));
  }
  router.post('/api/admin/tools/:id/action',safe(async (req,res)=>res.json(await rack.change(db,req.params.id,req.body||{}))));
  router.get('/admin/settings',adminGate,safe(async (req,res)=>res.render('admin-settings',{settings:await site.settings(db),modules:admin.modules,title:'Site settings',adminUser:services.config.ownerName||'Owner'})));
  router.get('/api/admin/settings',safe(async (req,res)=>res.json(await site.settings(db))));
  router.put('/api/admin/settings',safe(async (req,res)=>{
    const {key,value} = req.body||{};
    if (typeof key!=='string' || !/^[a-zA-Z_][a-zA-Z0-9_:-]{0,99}$/.test(key) || typeof value!=='string' || value.length>10000 || ['__proto__','constructor','prototype','_p_rack_zone','_p_inventory_seed','_p_guide_seed'].includes(key)) site.fail(422,'Choose an editable setting and a shorter value.');
    if (key.endsWith('_url') && value && !/^https:\/\/[^\s]+$/i.test(value)) site.fail(422,'Use a secure HTTPS image address.');
    await db.run('INSERT INTO admin_settings(key,value) VALUES ($1,$2) ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value,updated_at=NOW()',[key,value]);
    res.json({success:true});
  }));
  router.post('/api/admin/upload-image',safe(async (req,res)=>{
    const data = String((req.body||{}).data||'');
    if (data.length>1800000 || !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(data)) site.fail(422,'Choose a PNG, JPEG or WebP image smaller than 1 MB.');
    if (!services.media || !services.media.uploader || typeof services.media.uploader.upload!=='function') site.fail(503,'Image storage is unavailable. Use an HTTPS image address instead.');
    let result;
    try { result = await services.media.uploader.upload(data,{folder:'fernwick-tools',allowed_formats:['png','jpg','jpeg','webp']}); } catch(e) { site.fail(502,'The image could not be uploaded. Try again or use an HTTPS address.'); }
    if (!result || !result.secure_url) site.fail(502,'No image was stored. Try a different file.');
    res.json({imageUrl:result.secure_url});
  }));
  router.post('/api/admin/generate-image',safe(async (req,res)=>{
    const prompt = String((req.body||{}).prompt||'').trim();
    if (!prompt || prompt.length>1000) site.fail(422,'Describe the illustration in 1–1000 characters.');
    try {
      const imageUrl = await services.ai.generateImage(prompt+' Flat workshop manual illustration on ivory paper, cobalt linework, no words.',{aspectRatio:'4:3'});
      if (!imageUrl) throw new Error();
      res.json({imageUrl});
    } catch(e) { site.fail(502,'The illustration could not be generated. Upload an image or try again later.'); }
  }));
  router.use('/api',(req,res)=>res.status(404).json({error:'This rack operation does not exist.'}));
  router.use((req,res)=>res.redirect(req.tenantPath('/')));

  
// Auto-injected admin page routes for orphaned views
router.get('/admin/posts', async function(req, res) {
  if (!services.admin.isAdmin(req)) return res.redirect('.');
  var items = await db.all('SELECT * FROM posts ORDER BY created_at DESC');
  res.render('admin-posts', { items: items });
});
router.get('/admin/tools', async function(req, res) {
  if (!services.admin.isAdmin(req)) return res.redirect('.');
  var items = await db.all('SELECT * FROM tools ORDER BY created_at DESC');
  res.render('admin-tools', { items: items });
});

// ========== ADMIN BACKEND PAGE ROUTES (auto-injected fallback) ==========
function requireAdmin(req, res, next) {
  if (req.query.admin_token) {
    try {
      var jwt = require('jsonwebtoken');
      var payload = jwt.verify(req.query.admin_token, services.jwtSecret);
      if (payload.admin === true && payload.slug === 'fernwick-tool-library') {
        // Set self-verifying JWT cookie — works across all replicas without Redis
        try {
          var adminJwt = jwt.sign({ admin: true, slug: 'fernwick-tool-library', userId: payload.userId || 0 }, services.jwtSecret, { expiresIn: '24h' });
          res.cookie('pwa_admin_fernwick-tool-library', adminJwt, {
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
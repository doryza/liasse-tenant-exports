const cal=require('./lib/calendar');
const admin=require('./lib/admin');
const modules=require('./lib/modules');
const {defaults,translations}=require('./lib/copy');
const fontRoute=require('./lib/type');
module.exports=function(services) {
  const express=require('express');
  const router=express.Router();
  const db=services.db;
  let configured=false;
  function safe(fn) {
    return async function(req,res) {
      try { await fn(req,res); }
      catch (e) {
        let status=e.status||500;
        let error=e.status?e.message:'The desk could not finish this request. Refresh and try again.';
        if (e.code==='23505'||/duplicate key|unique constraint/i.test(e.message)) { status=409; error='That room position or hour is already in use. Choose another.'; }
        if (e.code==='23503'||/foreign key constraint/i.test(e.message)) { status=409; error='This hour or room is linked to a booking. Move or remove the booking first.'; }
        if (['22008','22007','23514','22P02'].includes(e.code)) { status=400; error='Check the date and field values, then try again.'; }
        if (req.path.startsWith('/api/')) return res.status(status).json({error,...(e.extra||{})});
        res.status(status).render('error',{...baseLocals(defaults,req),error,page:'error',title:'Desk unavailable'});
      }
    };
  }
  function baseLocals(settings,req) {
    return {settings,t:translations(settings),lang:'en',user:req.user||null,dateLabel:cal.dateLabel,range:cal.range,hour:cal.hour,page:'',title:'',modules,adminUser:services.config.ownerName||'Studio staff'};
  }
  async function locals(req) {
    if (!configured) {
      const ready=await db.get("SELECT key FROM admin_settings WHERE key='_p_business_seeded'");
      if (!ready) {
        const c=services.config;
        for (const [k,v] of Object.entries({contact_email:c.contactEmail,contact_phone:c.contactPhone,business_address:c.businessAddress})) if (v) await db.run('INSERT INTO admin_settings(key,value) VALUES($1,$2) ON CONFLICT(key) DO NOTHING',[k,v]);
        if (c.businessName||c.displayName) await db.run('INSERT INTO admin_settings(key,value) VALUES($1,$2) ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value WHERE admin_settings.value=$3',['business_name',c.businessName||c.displayName,defaults.business_name]);
        await db.run("INSERT INTO admin_settings(key,value) VALUES('_p_business_seeded','1') ON CONFLICT(key) DO NOTHING");
      }
      configured=true;
    }
    return baseLocals({...defaults,...await admin.settings(db)},req);
  }
  function owner(req,res,next) {
    if (!services.admin.isAdmin(req)) return req.path.startsWith('/api/')||req.originalUrl.includes('/api/admin/')?res.status(403).json({error:'Staff access is required.'}):res.redirect(req.tenantPath('/admin/login'));
    next();
  }
  router.use(express.json({limit:'4mb'}));
  router.use(function(req,res,next) {
    if (req.path.startsWith('/api/')||['/staff','/my-hours','/'].includes(req.path)||req.path.startsWith('/admin')) res.set('Cache-Control','private, no-store');
    if (!['GET','HEAD','OPTIONS'].includes(req.method)&&(req.get('Sec-Fetch-Site')==='cross-site'||!req.is('application/json'))) return res.status(403).json({error:'Use the form on this site to make changes.'});
    next();
  });
  router.use(async function(req,res,next) {
    if (req.method==='GET'&&['/','/rooms','/my-hours'].includes(req.path)) {
      try { await db.run('INSERT INTO site_visits(path) VALUES($1)',[req.path]); } catch {}
    }
    next();
  });
  router.get('/type/:file',fontRoute(services));
  router.get('/',services.auth.optionalAuth,safe(async(req,res)=>{
    const v=await locals(req);
    res.render('index',{...v,page:'home',title:v.t.home,board:await cal.board(db,req.query.day)});
  }));
  router.get('/rooms',services.auth.optionalAuth,safe(async(req,res)=>{
    const v=await locals(req);
    const rooms=await db.all('SELECT * FROM rooms ORDER BY channel');
    const count=await db.get('SELECT count(*)::int AS n FROM posts WHERE published=1');
    const pages=Math.max(1,Math.ceil(count.n/10));
    const current=Math.min(pages,Math.max(1,parseInt(req.query.p,10)||1));
    const notes=await db.all('SELECT * FROM posts WHERE published=1 ORDER BY id LIMIT 10 OFFSET $1',[(current-1)*10]);
    res.render('rooms',{...v,page:'guide',title:v.t.guide,rooms,notes,pages,current});
  }));
  router.get('/my-hours',services.auth.optionalAuth,safe(async(req,res)=>{
    const v=await locals(req);
    res.render('my-hours',{...v,page:'mine',title:v.t.mine});
  }));
  router.get('/api/my-hours',services.auth.requireAuth,safe(async(req,res)=>res.json(await cal.register(db,req.query.p,req.user.id))));
  router.get('/api/board',safe(async(req,res)=>{
    const v=await locals(req);
    const board=await cal.board(db,req.query.day);
    const html=await new Promise((resolve,reject)=>res.render('partials/board',{...v,board},(e,h)=>e?reject(e):resolve(h)));
    res.json({day:board.day,html});
  }));
  router.post('/api/bookings',services.auth.optionalAuth,safe(async(req,res)=>{
    const {slot_id,group_alias,request_key}=req.body||{};
    const b=await cal.create(services,{slot_id,group_alias,request_key},req.user?.id);
    res.status(201).json({booking:{reference:b.reference,room:b.room,day:b.day,start_hour:b.start_hour,group_alias:b.group_alias,slot_id:b.slot_id}});
  }));
  router.get('/staff',owner,safe(async(req,res)=>{
    const v=await locals(req);
    const search=typeof req.query.q==='string'?req.query.q.trim().slice(0,100):'';
    const result=await cal.register(db,req.query.p,undefined,search);
    const moved=/^\d{1,9}$/.test(req.query.moved||'')?await cal.byId(db,req.query.moved):null;
    res.render('staff',{...v,...result,page:'staff',title:v.t.staff,moved,search});
  }));
  router.use('/api/admin',owner);
  router.get('/admin',safe(async(req,res)=>{
    if (!services.admin.isAdmin(req)) return res.redirect(req.tenantPath('/admin/login'));
    const v=await locals(req);
    const stats=await admin.stats(services);
    const recent=await db.all(cal.listSQL+' ORDER BY b.created_at DESC LIMIT 5');
    res.render('admin',{...v,page:'dashboard',title:'Dashboard',stats,recent});
  }));
  router.get('/admin/settings',owner,safe(async(req,res)=>res.render('admin-settings',{...await locals(req),page:'settings',title:'Site wording'})));
  router.get('/api/admin/stats',safe(async(req,res)=>res.json(await admin.stats(services))));
  router.get('/api/admin/submissions',safe(async(req,res)=>res.json({submissions:await db.all(cal.listSQL+' ORDER BY b.created_at DESC')})));
  router.get('/api/admin/modules',safe(async(req,res)=>res.json({modules:await admin.definitions(db),settingsFields:[]})));
  router.get('/api/admin/settings',safe(async(req,res)=>res.json(await admin.settings(db))));
  router.put('/api/admin/settings',safe(async(req,res)=>{
    await admin.saveSetting(db,req.body.key,req.body.value);
    res.json({success:true});
  }));
  router.put('/api/admin/bookings/:id/move',safe(async(req,res)=>res.json({booking:await cal.change(services,cal.integer(req.params.id),req.body,true)})));
  router.post('/api/admin/upload',safe(async(req,res)=>{
    const data=req.body?.data;
    if (typeof data!=='string'||data.length>3900000||!/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(data)) throw cal.fault(400,'Choose a JPG, PNG or WebP image smaller than 2.7 MB.');
    if (!services.media?.uploader?.upload) throw cal.fault(503,'Image storage is unavailable. Paste an HTTPS image address instead.');
    try {
      const image=await services.media.uploader.upload(data,{folder:'rehearsal-rooms',allowed_formats:['jpg','jpeg','png','webp']});
      if (!image?.secure_url) throw new Error();
      res.json({imageUrl:image.secure_url});
    } catch { throw cal.fault(502,'The upload did not finish. Try a smaller image or paste its HTTPS address.'); }
  }));
  router.post('/api/admin/generate-image',safe(async(req,res)=>{
    const prompt=String(req.body.prompt||'').trim();
    if (!prompt||prompt.length>1400) throw cal.fault(400,'Describe the image in 1 to 1,400 characters.');
    try {
      const imageUrl=await services.ai.generateImage(prompt,{aspectRatio:'4:3'});
      if (!imageUrl) throw new Error();
      res.json({imageUrl});
    } catch { throw cal.fault(502,'The image could not be generated. Try again or upload a photo.'); }
  }));
  for (const m of modules) {
    router.get('/admin/'+m.key,owner,safe(async(req,res)=>{
      await cal.ensureWeek(db);
      const defs=await admin.definitions(db);
      res.render('admin-'+m.key,{...await locals(req),page:m.key,title:m.label,definition:defs.find(d=>d.key===m.key),items:await admin.list(db,m)});
    }));
    router.get('/api/admin/'+m.key,safe(async(req,res)=>res.json({[m.key]:await admin.list(db,m)})));
    router.post('/api/admin/'+m.key,safe(async(req,res)=>res.status(201).json({[m.singular]:await admin.write(services,m,req.body)})));
    router.put('/api/admin/'+m.key+'/:id',safe(async(req,res)=>res.json({[m.singular]:await admin.write(services,m,req.body,cal.integer(req.params.id))})));
    router.delete('/api/admin/'+m.key+'/:id',safe(async(req,res)=>{
      await admin.remove(db,m,cal.integer(req.params.id));
      res.json({success:true});
    }));
  }
  router.use('/api',function(req,res) { res.status(404).json({error:'This desk endpoint does not exist.'}); });
  router.get(/.*/,function(req,res,next) {
    if (/^\/admin\/api(?:\/|$)/i.test(req.path)) return res.status(404).json({error:'Not found'});
    // Let the platform handle admin routes not registered by this app, including login.
    if (/^\/admin(?:\/|$)/i.test(req.path)) return next();
    res.redirect(req.tenantPath('/'));
  });
  
// Auto-injected admin page routes for orphaned views
router.get('/admin/bookings', async function(req, res) {
  if (!services.admin.isAdmin(req)) return res.redirect('.');
  var items = await db.all('SELECT * FROM bookings ORDER BY created_at DESC');
  res.render('admin-bookings', { items: items });
});
router.get('/admin/posts', async function(req, res) {
  if (!services.admin.isAdmin(req)) return res.redirect('.');
  var items = await db.all('SELECT * FROM posts ORDER BY created_at DESC');
  res.render('admin-posts', { items: items });
});
router.get('/admin/rooms', async function(req, res) {
  if (!services.admin.isAdmin(req)) return res.redirect('.');
  var items = await db.all('SELECT * FROM rooms ORDER BY created_at DESC');
  res.render('admin-rooms', { items: items });
});
router.get('/admin/slots', async function(req, res) {
  if (!services.admin.isAdmin(req)) return res.redirect('.');
  var items = await db.all('SELECT * FROM slots ORDER BY created_at DESC');
  res.render('admin-slots', { items: items });
});
  // Catch-all: redirect unknown GET routes to PWA home (prevents "Cannot GET" errors)
  // Only matches GET requests — POST/PUT/DELETE API endpoints are unaffected

// ========== ADMIN BACKEND PAGE ROUTES (auto-injected fallback) ==========
function requireAdmin(req, res, next) {
  if (req.query.admin_token) {
    try {
      var jwt = require('jsonwebtoken');
      var payload = jwt.verify(req.query.admin_token, services.jwtSecret);
      if (payload.admin === true && payload.slug === 'traverse-rehearsal-rooms') {
        // Set self-verifying JWT cookie — works across all replicas without Redis
        try {
          var adminJwt = jwt.sign({ admin: true, slug: 'traverse-rehearsal-rooms', userId: payload.userId || 0 }, services.jwtSecret, { expiresIn: '24h' });
          res.cookie('pwa_admin_traverse-rehearsal-rooms', adminJwt, {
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
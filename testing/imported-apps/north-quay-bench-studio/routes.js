const D = require('./lib/desk');
const M = require('./lib/modules');
const G = require('./lib/guards');
const C = require('./lib/copy');
module.exports = function(services) {
  const express = require('express');
  const router = express.Router();
  const db = services.db;
  const optional = services.auth.optionalAuth;
  function wrap(fn) {
    return async function(req,res,next) {
      try { await fn(req,res,next); } catch (e) { next(e); }
    };
  }
  function owner(req,res,next) {
    if (services.admin.isAdmin(req)) return next();
    if (req.originalUrl.includes('/api/')) return res.status(403).json({error:'Studio administrator access is required.'});
    return res.redirect(req.tenantPath('/admin/login'));
  }
  function staff(req,res,next) {
    if (services.admin.isAdmin(req)) return next();
    return res.redirect(303,req.tenantPath('/staff/sign-in'));
  }
  router.use(function(req,res,next) {
    res.set('Referrer-Policy','same-origin');
    res.set('Cache-Control','private, no-store, max-age=0');
    res.set('X-Content-Type-Options','nosniff');
    res.vary('Cookie');
    if (req.path.startsWith('/admin') || req.path.startsWith('/staff') || req.path.startsWith('/api/') || req.path==='/confirmation') res.set('X-Robots-Tag','noindex, nofollow');
    next();
  });
  router.use('/api/admin',owner);
  router.use('/api/admin',function(req,res,next) {
    if (['POST','PUT','DELETE'].includes(req.method) && (!G.local(req,false) || (req.method!=='DELETE' && !req.is('application/json')))) return res.status(403).json({error:'Use a same-site admin request.'});
    next();
  });
  router.use(express.urlencoded({extended:false,limit:'24kb'}));
  router.use(express.json({limit:'3mb'}));
  router.use(async function(req,res,next) {
    if (req.method==='GET' && ['/','/guide','/reserve','/staff/sign-in'].includes(req.path)) {
      try { await db.run('INSERT INTO site_visits (path) VALUES ($1)',[req.path]); } catch {}
    }
    next();
  });
  async function locals(req,res,title) {
    const settings = await C.settingsFor(services);
    return {settings,t:C.words(settings),lang:'en',title,user:req.user || null,tenantBase:req.tenantPath('/'),csrf:G.formToken(req,res,services),benches:D.benches,dateLabel:D.dateLabel,clock:D.clock,interval:D.interval,state:D.state,staffPage:req.path.startsWith('/staff'),adminUser:(services.config || {}).ownerName || 'Administrator'};
  }
  async function index(req,res,query,notice='',alias='',status=200) {
    const g = await D.gauge(db,query);
    const selected = D.choice(g,query.bench,query.start);
    const base = await locals(req,res,'Booking desk');
    res.status(status).render('index',{...base,g,selected,notice,alias,attempt:services.crypto.randomBytes(20)});
  }
  router.get('/',optional,wrap(async (req,res) => { await index(req,res,req.query); }));
  router.get('/api/availability',wrap(async (req,res) => {
    const g = await D.gauge(db,req.query);
    res.json({day:g.day,days:g.days,minutes:g.length,rows:g.rows});
  }));
  router.get('/gauge',optional,wrap(async (req,res) => {
    const g = await D.gauge(db,req.query);
    res.render('partials/gauge',{...await locals(req,res,'Timetable'),g,selected:null});
  }));
  router.get('/reserve',optional,wrap(async (req,res) => {
    const g = await D.gauge(db,req.query);
    const selected = g.day===req.query.day && D.choice(g,req.query.bench,req.query.start);
    if (!selected) return await index(req,res,{day:g.day,minutes:g.length},'Choose an open time from the timetable.');
    res.render('reserve',{...await locals(req,res,'Reserve a bench'),g,selected,alias:'',attempt:services.crypto.randomBytes(20)});
  }));
  router.post('/confirmation',optional,wrap(async (req,res) => {
    const token = G.checkForm(req);
    if (!/^[a-f0-9]{40}$/.test(req.body.attempt || '')) throw D.fault(403,'Reopen the timetable to start a new reservation.');
    try {
      const key = services.crypto.sha256(token+':'+req.body.attempt);
      const booking = await D.claim(services,req.body,key);
      res.status(201).render('confirmation',{...await locals(req,res,'Bench reserved'),booking});
    } catch (e) {
      if (![409,422].includes(e.statusCode)) throw e;
      const q = {day:req.body.studio_day,minutes:req.body.duration};
      await index(req,res,q,e.message,typeof req.body.group_alias==='string'?req.body.group_alias.slice(0,40):'',e.statusCode);
    }
  }));
  router.get('/confirmation',(req,res) => res.redirect(req.tenantPath('/')));
  router.get('/guide',optional,wrap(async (req,res) => {
    const total = await db.get('SELECT count(*)::int AS n FROM posts WHERE published=1');
    const pages = Math.max(1,Math.ceil(total.n/8));
    const page = Math.min(pages,Math.max(1,parseInt(req.query.page,10) || 1));
    const notes = await db.all('SELECT id,title,content,category,image_url FROM posts WHERE published=1 ORDER BY id LIMIT 8 OFFSET $1',[(page-1)*8]);
    res.render('guide',{...await locals(req,res,'Desk guide'),notes,pages,page});
  }));
  router.get('/staff/sign-in',optional,wrap(async (req,res) => {
    if (services.admin.isAdmin(req)) return res.redirect(req.tenantPath('/staff'));
    res.render('staff-sign-in',await locals(req,res,'Staff sign-in'));
  }));
  router.get('/staff/enter',(req,res) => {
    if (services.admin.isAdmin(req)) return res.redirect(req.tenantPath('/staff'));
    res.cookie('nq_staff_return','1',{...G.options(req),maxAge:900000});
    res.redirect(req.tenantPath('/admin/login'));
  });
  async function ledger(req,res,day,message='') {
    const studioDay = D.validDay(day)?day:D.nowDesk().day;
    const rows = await D.list(db,studioDay);
    res.render('staff',{...await locals(req,res,'Staff desk'),day:studioDay,rows,message});
  }
  router.get('/staff',staff,optional,wrap(async (req,res) => { await ledger(req,res,req.query.day); }));
  router.get('/api/staff/reservations',owner,wrap(async (req,res) => {
    res.json({reservations:await D.list(db,D.validDay(req.query.day)?req.query.day:D.nowDesk().day)});
  }));
  router.get('/staff/cancel/:id',staff,optional,wrap(async (req,res) => {
    const booking = await db.get('SELECT '+D.projection+' FROM reservations WHERE id=$1',[G.id(req.params.id)]);
    if (!booking) throw D.fault(404,'This reservation is no longer on the ledger.');
    res.render('staff-cancel',{...await locals(req,res,'Cancel reservation'),booking});
  }));
  router.post('/staff/cancel',staff,wrap(async (req,res) => {
    G.checkForm(req);
    const booking = await db.get('DELETE FROM reservations WHERE id=$1 AND revision=$2 RETURNING '+D.projection,[G.id(req.body.id),G.id(req.body.revision)]);
    if (!booking) throw D.fault(409,'This reservation changed or was already cancelled. Check the current staff ledger.');
    await ledger(req,res,booking.studio_day,booking.bench+', '+D.dateLabel(booking.studio_day,'heading')+', '+D.interval(booking.start_minute,booking.duration)+' Toronto time is now open.');
  }));
  router.get('/admin',wrap(async (req,res) => {
    if (!services.admin.isAdmin(req)) return res.redirect(req.tenantPath('/admin/login'));
    if (G.cookie(req,'nq_staff_return')==='1') {
      res.clearCookie('nq_staff_return',G.options(req));
      return res.redirect(req.tenantPath('/staff'));
    }
    const stats = await M.stats(services);
    const recent = await db.all('SELECT '+D.projection+' FROM reservations ORDER BY created_at DESC LIMIT 6');
    res.render('admin',{...await locals(req,res,'Studio overview'),stats,recent,modules:M.modules});
  }));
  router.get('/api/admin/stats',wrap(async (req,res) => res.json(await M.stats(services))));
  router.get('/api/admin/submissions',wrap(async (req,res) => res.json({submissions:await D.list(db)})));
  router.get('/api/admin/modules',(req,res) => res.json(M.modules));
  for (const mod of M.modules) {
    const path = '/api/admin/'+mod.key;
    router.get('/admin/'+mod.key,owner,wrap(async (req,res) => {
      res.render('admin-'+mod.key,{...await locals(req,res,mod.label),moduleDef:mod,modules:M.modules,items:await M.items(db,mod.key),today:D.nowDesk().day});
    }));
    router.get(path,wrap(async (req,res) => res.json({[mod.key]:await M.items(db,mod.key)})));
    router.post(path,wrap(async (req,res) => res.status(201).json({[mod.singular]:await M.save(services,mod.key,null,req.body)})));
    router.put(path+'/:id',wrap(async (req,res) => res.json({[mod.singular]:await M.save(services,mod.key,G.id(req.params.id),req.body)})));
    router.delete(path+'/:id',wrap(async (req,res) => {
      const id = G.id(req.params.id);
      if (mod.key==='reservations') {
        const revision = G.id(req.query.revision ?? req.body?.revision);
        const cancelled = await db.get('DELETE FROM reservations WHERE id=$1 AND revision=$2 RETURNING id',[id,revision]);
        if (!cancelled) throw D.fault(409,'The reservation changed or was already cancelled. Reload the ledger before cancelling.');
        return res.json({success:true});
      }
      const removed = await db.get('DELETE FROM posts WHERE id=$1 RETURNING id',[id]);
      if (!removed) throw D.fault(404,'This entry was already removed.');
      res.json({success:true});
    }));
  }
  const imageKeys = ['_p_hero_image_url','_p_alder_image_url','_p_birch_image_url','_p_nav_logo_url'];
  const siteKeys = ['business_name',...Object.keys(C.defaults),'contact_email','contact_phone','business_address',...imageKeys];
  router.get('/admin/settings',owner,wrap(async (req,res) => {
    res.render('admin-settings',{...await locals(req,res,'Studio settings'),modules:M.modules,siteKeys,imageKeys,copyKeys:Object.keys(C.text)});
  }));
  router.get('/api/admin/settings',wrap(async (req,res) => res.json(await C.settingsFor(services))));
  router.put('/api/admin/settings',wrap(async (req,res) => {
    const {key,value} = req.body;
    if (!siteKeys.includes(key) && !Object.keys(C.text).some(k => key==='text_'+k+'_en')) throw D.fault(422,'Choose an editable studio setting.');
    if (typeof value!=='string' || value.length>6000) throw D.fault(422,'Use text of up to 6,000 characters.');
    if (imageKeys.includes(key)) D.cleanImage(value);
    if (['business_name','hero_title'].includes(key) && !value.trim()) throw D.fault(422,'This heading cannot be empty.');
    await db.run('INSERT INTO admin_settings (key,value) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value,updated_at=NOW()',[key,value.trim()]);
    res.json({success:true});
  }));
  router.post('/api/admin/upload',wrap(async (req,res) => {
    const data = req.body.data;
    if (typeof data!=='string' || data.length>2800000 || !/^data:image\/(png|jpeg|webp);base64,[a-z0-9+/=]+$/i.test(data)) throw D.fault(422,'Choose a PNG, JPEG or WebP under 2 MB.');
    if (!services.media?.uploader?.upload) throw D.fault(503,'Image storage is unavailable. Paste a hosted HTTPS image address instead.');
    try {
      const result = await services.media.uploader.upload(data,{folder:'studio-art',allowed_formats:['png','jpg','jpeg','webp']});
      if (!result?.secure_url) throw new Error();
      res.json({imageUrl:result.secure_url});
    } catch { throw D.fault(502,'The image was not uploaded. Try a smaller file or a hosted image address.'); }
  }));
  router.post('/api/admin/generate-image',wrap(async (req,res) => {
    const prompt = typeof req.body.prompt==='string' ? req.body.prompt.trim() : '';
    if (!prompt || prompt.length>1000) throw D.fault(422,'Describe the artwork in 1 to 1,000 characters.');
    try {
      const url = await services.ai.generateImage(prompt+'; cobalt workshop technical illustration on ivory, no text overlays, no people.',{aspectRatio:'4:3'});
      if (!url) throw new Error();
      res.json({imageUrl:url});
    } catch { throw D.fault(503,'Artwork could not be generated. Try again or upload an image.'); }
  }));
  router.use('/api',(req,res) => res.status(404).json({error:'This desk endpoint does not exist.'}));
  router.use((req,res) => res.redirect(req.tenantPath('/')));
  router.use(async function(error,req,res,next) {
    if (res.headersSent) return next(error);
    const status = error.statusCode && error.statusCode>=400 && error.statusCode<500 ? error.statusCode : error.statusCode===503?503:500;
    const message = error.statusCode && error.statusCode<500 ? error.message : 'The desk could not finish this request. Refresh and try again.';
    if (req.originalUrl.includes('/api/')) return res.status(status).json({error:message});
    try { res.status(status).render('error',{...await locals(req,res,'Check the desk'),message}); }
    catch { res.status(503).type('text').send('The studio desk is temporarily unavailable. Please reload in a moment.'); }
  });

  
// Auto-injected admin page routes for orphaned views
router.get('/admin/posts', async function(req, res) {
  if (!services.admin.isAdmin(req)) return res.redirect('.');
  var items = await db.all('SELECT * FROM posts ORDER BY created_at DESC');
  res.render('admin-posts', { items: items });
});
router.get('/admin/reservations', async function(req, res) {
  if (!services.admin.isAdmin(req)) return res.redirect('.');
  var items = await db.all('SELECT * FROM reservations ORDER BY created_at DESC');
  res.render('admin-reservations', { items: items });
});

// ========== ADMIN BACKEND PAGE ROUTES (auto-injected fallback) ==========
function requireAdmin(req, res, next) {
  if (req.query.admin_token) {
    try {
      var jwt = require('jsonwebtoken');
      var payload = jwt.verify(req.query.admin_token, services.jwtSecret);
      if (payload.admin === true && payload.slug === 'north-quay-bench-studio') {
        // Set self-verifying JWT cookie — works across all replicas without Redis
        try {
          var adminJwt = jwt.sign({ admin: true, slug: 'north-quay-bench-studio', userId: payload.userId || 0 }, services.jwtSecret, { expiresIn: '24h' });
          res.cookie('pwa_admin_north-quay-bench-studio', adminJwt, {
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
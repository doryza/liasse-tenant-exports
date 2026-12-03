const words = require('./lib/words');
const programme = require('./lib/programme');
const content = require('./lib/content');
module.exports = function(services) {
  const router = require('express').Router();
  const db = services.db;
  const T = {fr:words.fr,en:words.en};
  const tables = ['screenings','venues','posts'];
  const validLang = v=>v==='fr' || v==='en';
  let contactsReady = false;
  function gate(req,res,next) {
    if (!services.admin.isAdmin(req)) return req.path.startsWith('/api/') ? res.status(403).json({error:res.locals.t.notAllowed}) : res.redirect(req.tenantPath('/admin/login'));
    if (!['GET','HEAD'].includes(req.method) && req.get('Sec-Fetch-Site')==='cross-site') return res.status(403).json({error:res.locals.t.notAllowed});
    res.set('Cache-Control','private, no-store');
    next();
  }
  function run(fn) {
    return async function(req,res,next) {
      try { await fn(req,res,next); }
      catch (e) {
        const t = res.locals.t || T.fr;
        const status = e.code==='23503' || e.code==='23505' ? 409 : 500;
        const msg = e.code==='23503' ? t.inUse : e.code==='23505' ? t.duplicate : t.serverError;
        if (req.path.startsWith('/api/') || req.path.startsWith('/admin')) return res.status(status).json({error:msg});
        res.status(503).render('message',{notice:t.loadError,missing:false});
      }
    };
  }
  async function settings() {
    if (!contactsReady) {
      const c = services.config || {};
      for (const [key,value] of Object.entries({contact_email:c.contactEmail,contact_phone:c.contactPhone,business_name:c.businessName || c.displayName,business_address:c.businessAddress})) {
        if (value) await db.run('INSERT INTO admin_settings (key,value) VALUES ($1,$2) ON CONFLICT (key) DO NOTHING',[key,value]);
      }
      contactsReady = true;
    }
    const rows = await db.all('SELECT key,value FROM admin_settings');
    return Object.fromEntries(rows.map(r=>[r.key,r.value]));
  }
  function applyTextOverrides(t,s,lang) {
    for (const [key,v] of Object.entries(s)) {
      if (!key.startsWith('text_') || !key.endsWith('_'+lang)) continue;
      const name = key.slice(5,-(lang.length+1)).replace(/^t:/,'');
      if (Object.hasOwn(t,name)) t[name] = v;
    }
    return t;
  }
  router.use(async function(req,res,next) {
    const seg = req.path.split('/')[1];
    const lang = validLang(req.query.lang) ? req.query.lang : validLang(seg) ? seg : validLang(req.cookies && req.cookies.pwa_lang) ? req.cookies.pwa_lang : 'fr';
    if (validLang(req.query.lang) || validLang(seg)) res.cookie('pwa_lang',lang,{maxAge:31536000000,sameSite:'lax',path:req.tenantPath('/')});
    const f = programme.filters(req.query);
    const q = programme.search(f);
    Object.assign(res.locals,{tenantRoot:req.tenantPath('/'),lang,t:{...T[lang]},settings:{hero_title:'Cinéma des Brumes',festival_port:'Port-Serein',festival_year:'2026'},f,q,genres:programme.genres,days:programme.days,search:programme.search,filmPath:programme.path,user:null,docTitle:'Cinéma des Brumes',clean:req.tenantUrl('/'+lang),home:lang+q,frLink:'fr'+q,enLink:'en'+q,adminPath:req.path.replace(/^\//,''),notice:'',row:null,isDetail:false});
    if (req.method==='GET' && !req.path.startsWith('/api/') && !req.path.startsWith('/admin') && !req.path.includes('.')) {
      try { await db.run('INSERT INTO site_visits (path) VALUES ($1)',[req.path.slice(0,200)]); } catch {}
    }
    next();
  });
  const load = run(async function(req,res,next) {
    const s = await settings();
    res.locals.settings = {...res.locals.settings,...s};
    res.locals.t = applyTextOverrides({...T[res.locals.lang]},s,res.locals.lang);
    next();
  });
  function localization(req,res,id) {
    const {lang,f} = res.locals;
    const q = programme.search(f);
    const actual = req.path.split('/')[1];
    if ((validLang(actual) && actual!==lang) || (id && req.path!==('/'+programme.path(lang,id)))) {
      res.redirect(req.tenantPath('/'+programme.path(lang,id))+q);
      return false;
    }
    Object.assign(res.locals,{clean:req.tenantUrl('/'+programme.path(lang,id)),frLink:programme.path('fr',id)+q,enLink:programme.path('en',id)+q,user:req.user || null});
    res.set('Content-Language',lang);
    res.set('Cache-Control','private, no-cache');
    res.vary('Cookie');
    return true;
  }
  router.get(['/','/fr','/en'],services.auth.optionalAuth,load,run(async function(req,res) {
    if (!localization(req,res)) return;
    const {lang,f,t,settings:s} = res.locals;
    const result = await programme.ledger(db,f);
    const rooms = await db.all('SELECT * FROM venues ORDER BY id');
    const q = programme.search({...f,page:result.page});
    res.render('index',{...result,rooms,q,home:lang+q,frLink:'fr'+q,enLink:'en'+q,docTitle:s.hero_title+' · '+t.schedule,countLabel:(result.count===1?t.countOne:t.countMany).replace('{n}',result.count)});
  }));
  router.get(['/fr/p/:id','/en/p/:id'],services.auth.optionalAuth,load,run(async function(req,res) {
    const {lang,f,t,settings:s} = res.locals;
    const id = /^\d{1,9}$/.test(req.params.id) ? Number(req.params.id) : 0;
    const row = id ? await programme.sheet(db,id) : null;
    if (!row) return res.status(404).render('message',{missing:true,notice:t.missingTitle,docTitle:t.missingTitle+' · '+s.hero_title});
    if (!localization(req,res,id)) return;
    const page = await programme.rowPage(db,row,f);
    const back = lang+programme.search({...f,page})+'#film-'+id;
    res.render('projection',{row,isDetail:true,back,docTitle:row['title_'+lang]+' · '+s.hero_title,ordinal:(id<=row.total?t.screenOf:t.screenId).replace('{id}',id).replace('{n}',row.total)});
  }));
  async function getModules(res) {
    const rooms = await db.all('SELECT id,name FROM venues ORDER BY name');
    return content.modules(res.locals.lang,res.locals.t,rooms);
  }
  async function stats() {
    const v = await db.get("SELECT count(*)::int AS total,count(*) FILTER (WHERE created_at>=NOW()-INTERVAL '7 days')::int AS recent FROM site_visits");
    let userCount = null;
    let pushSubscriberCount = null;
    try { userCount = await services.auth.getUserCount(); } catch {}
    try { pushSubscriberCount = await services.push.getSubscriptionCount(); } catch {}
    return {userCount,pushSubscriberCount,totalVisits:v.total,recentVisits:v.recent};
  }
  router.get('/admin',function(req,res,next) {
    if (!services.admin.isAdmin(req)) return res.redirect(req.tenantPath('/admin/login'));
    next();
  },gate,load,run(async function(req,res) {
    const mods = await getModules(res);
    const counts = {};
    for (const key of tables) counts[key] = (await db.get('SELECT count(*)::int AS n FROM '+key)).n;
    const recent = await db.all('SELECT id,title_fr,title_en,updated_at FROM screenings ORDER BY updated_at DESC,id LIMIT 5');
    res.render('admin',{mods,counts,recent,stats:await stats(),active:'dashboard',adminUser:services.config.ownerName || ''});
  }));
  router.get('/api/admin/stats',gate,run(async(req,res)=>res.json(await stats())));
  router.get('/api/admin/modules',gate,load,run(async(req,res)=>res.json({modules:await getModules(res),settingsFields:[]})));
  router.get('/api/admin/settings',gate,run(async(req,res)=>res.json(await settings())));
  router.put('/api/admin/settings',gate,run(async function(req,res) {
    const {key,value} = req.body || {};
    if (typeof key!=='string' || !/^[a-zA-Z0-9_:-]{1,120}$/.test(key) || typeof value!=='string' || value.length>8000 || key==='_p_festival_seeded') return res.status(400).json({error:res.locals.t.badInput});
    if (key.endsWith('_url') && value && !content.safeImage(value)) return res.status(400).json({error:res.locals.t.badUrl});
    if (['hero_title','festival_port','festival_year'].includes(key) && (!value.trim() || value.length>150)) return res.status(400).json({error:res.locals.t.badInput});
    await db.run('INSERT INTO admin_settings (key,value) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value,updated_at=NOW()',[key,value.trim()]);
    res.json({key,value:value.trim()});
  }));
  router.get('/admin/settings',gate,load,run(async function(req,res) {
    const {lang,t} = res.locals;
    const copyKeys = Object.keys(T[lang]).slice(0,Object.keys(T[lang]).indexOf('admin'));
    res.render('admin-settings',{mods:await getModules(res),active:'settings',copyKeys,baseCopy:T[lang],adminUser:services.config.ownerName || '',t});
  }));
  for (const key of tables) {
    const api = '/api/admin/'+key;
    router.get('/admin/'+key,gate,load,run(async function(req,res) {
      const mods = await getModules(res);
      const items = await db.all('SELECT * FROM '+key+' ORDER BY id');
      res.render('admin-'+key,{items,mods,mod:mods.find(m=>m.key===key),active:key,adminUser:services.config.ownerName || ''});
    }));
    router.get(api,gate,run(async function(req,res) {
      res.json({[key]:await db.all('SELECT * FROM '+key+' ORDER BY id')});
    }));
    const write = run(async function(req,res) {
      const m = (await getModules(res)).find(x=>x.key===key);
      const id = req.params.id;
      if (id && !/^[1-9]\d{0,8}$/.test(id)) return res.status(400).json({error:res.locals.t.badInput});
      const out = await content.save(db,m,id,req.body || {},res.locals.t);
      if (out.error) return res.status(out.status).json({error:out.error});
      res.status(id?200:201).json({[m.single]:out.row});
    });
    router.post(api,gate,write);
    router.put(api+'/:id',gate,write);
    router.delete(api+'/:id',gate,run(async function(req,res) {
      if (!/^[1-9]\d{0,8}$/.test(req.params.id)) return res.status(400).json({error:res.locals.t.badInput});
      const gone = await db.get('DELETE FROM '+key+' WHERE id=$1 RETURNING id',[req.params.id]);
      if (!gone) return res.status(404).json({error:res.locals.t.notFound});
      res.json({success:true,id:gone.id});
    }));
  }
  router.post('/api/admin/upload-image',gate,run(async function(req,res) {
    const data = req.body && req.body.data;
    if (typeof data!=='string' || data.length>2200000 || !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(data)) return res.status(400).json({error:res.locals.t.badFile});
    if (!services.media || !services.media.uploader || typeof services.media.uploader.upload!=='function') return res.status(503).json({error:res.locals.t.imageFail});
    try {
      const image = await services.media.uploader.upload(data,{folder:'cinema-des-brumes',allowed_formats:['jpg','jpeg','png','webp']});
      if (!content.safeImage(image.secure_url)) throw Error();
      res.json({imageUrl:image.secure_url});
    } catch { res.status(502).json({error:res.locals.t.imageFail}); }
  }));
  router.post('/api/admin/generate-image',gate,run(async function(req,res) {
    const prompt = String(req.body && req.body.prompt || '').trim();
    if (!prompt || prompt.length>1600) return res.status(400).json({error:res.locals.t.noPrompt});
    try {
      const ratio = req.body.aspectRatio==='16:9'?'16:9':'3:2';
      const imageUrl = await services.ai.generateImage(prompt+'. Two-ink coastal lithograph on warm paper. Soft slate silhouettes, a single perfectly aligned strip of sharply resolved cobalt linework across the same scene centred at 60% height, one fifth of the image height. No lettering or text overlays.',{aspectRatio:ratio});
      if (!content.safeImage(imageUrl)) throw Error();
      res.json({imageUrl});
    } catch { res.status(502).json({error:res.locals.t.imageFail}); }
  }));
  router.use(function(req,res,next) {
    if (/^\/(?:admin\/)?api(?:\/|$)/.test(req.path)) return res.status(404).json({error:res.locals.t.notFound});
    // Leave unmatched admin pages to the platform, including login and logout.
    if (req.path==='/admin' || req.path.startsWith('/admin/') || !['GET','HEAD'].includes(req.method)) return next();
    res.redirect(req.tenantPath('/'));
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
router.get('/admin/venues', async function(req, res) {
  if (!services.admin.isAdmin(req)) return res.redirect('.');
  var items = await db.all('SELECT * FROM venues ORDER BY created_at DESC');
  res.render('admin-venues', { items: items });
});
  // Catch-all: redirect unknown GET routes to PWA home (prevents "Cannot GET" errors)
  // Only matches GET requests — POST/PUT/DELETE API endpoints are unaffected

// ========== ADMIN BACKEND PAGE ROUTES (auto-injected fallback) ==========
function requireAdmin(req, res, next) {
  if (req.query.admin_token) {
    try {
      var jwt = require('jsonwebtoken');
      var payload = jwt.verify(req.query.admin_token, services.jwtSecret);
      if (payload.admin === true && payload.slug === 'cinema-des-brumes') {
        // Set self-verifying JWT cookie — works across all replicas without Redis
        try {
          var adminJwt = jwt.sign({ admin: true, slug: 'cinema-des-brumes', userId: payload.userId || 0 }, services.jwtSecret, { expiresIn: '24h' });
          res.cookie('pwa_admin_cinema-des-brumes', adminJwt, {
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
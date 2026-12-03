const C = require('./lib/catalogue');
const M = require('./lib/modules');
const A = require('./lib/admin-data');
const {words} = require('./lib/words');
module.exports = function(services) {
  const express = require('express');
  const router = express.Router();
  const db = services.db;
  let setup;
  function wrap(fn) {
    return async function(req,res,next) {
      try { return await fn(req,res,next); }
      catch {
        if (res.headersSent) return;
        if (req.originalUrl.includes('/api/')) return res.status(503).json({error:'Le registre ne répond pas. Réessayez dans un instant.'});
        return res.status(503).render('incident',{settings:res.locals.settings || {business_name:'Maison des Petits Tirages'},t:res.locals.t || words({}),mode:'gate',pageTitle:'Lecture interrompue',owner:false});
      }
    };
  }
  router.use('/api/admin',function(req,res,next) {
    res.set('Cache-Control','private, no-store');
    if (!services.admin.isAdmin(req)) return res.status(403).json({error:'Accès réservé à l’administration.'});
    next();
  });
  router.use('/admin',function(req,res,next) {
    // Login and logout are handled by the platform, outside this router.
    if (/^\/(login|logout)\/?$/i.test(req.path)) return next('router');
    res.set('Cache-Control','private, no-store');
    if (!services.admin.isAdmin(req)) return res.redirect(req.tenantPath('/admin/login'));
    next();
  });
  router.use(function(req,res,next) {
    if (!['GET','HEAD','OPTIONS'].includes(req.method)) {
      let origin;
      try { origin = req.get('Origin') && new URL(req.get('Origin')).host; } catch { return res.status(403).json({error:'Origine non reconnue.'}); }
      if ((origin && origin!==req.get('host')) || req.get('Sec-Fetch-Site')==='cross-site') return res.status(403).json({error:'Requête extérieure refusée.'});
      if (!req.is('application/json')) return res.status(415).json({error:'Envoyez les données au format JSON.'});
    }
    next();
  });
  router.use(express.json({limit:'2mb'}));
  router.use(wrap(async function(req,res,next) {
    res.set('Cache-Control','private, no-store');
    if (!setup) setup = A.configure(services).catch(e=>{setup=null;throw e;});
    await setup;
    if (req.method==='GET' && (req.path==='/' || /^\/zines\/[^/.]+$/.test(req.path))) {
      try { await db.run('INSERT INTO site_visits (path) VALUES ($1)',[req.path.slice(0,180)]); } catch {}
    }
    const all = await A.loadSettings(db);
    const settings = {};
    for (const key of ['business_name','hero_title','tagline','footer_text','_p_nav_logo_url']) settings[key] = all[key] || '';
    Object.assign(res.locals,{settings,t:words(all),lang:'fr',user:req.user || null,mode:'public',owner:services.admin.isAdmin(req),pageTitle:settings.hero_title || 'Catalogue',refLabel:C.refLabel,source:C.source,fallback:C.fallback,suffix:C.suffix,modules:M.modules,adminUser:services.config.ownerName || 'Personnel'});
    next();
  }));
  const optional = services.auth.optionalAuth;
  router.get('/',optional,wrap(async function(req,res) {
    res.render('index',await C.board(db,req.query));
  }));
  router.get('/catalogue/planche',optional,wrap(async function(req,res) {
    res.render('partials/planche',await C.board(db,req.query));
  }));
  router.get('/zines/:reference',optional,wrap(async function(req,res) {
    const ref = req.params.reference;
    const z = C.refPattern.test(ref) ? await db.get('SELECT * FROM zines WHERE reference=$1 AND archived=FALSE',[ref]) : null;
    const trail = C.suffix(C.queryText(req.query.q),Math.min(100000,parseInt(req.query.page,10)||1));
    if (!z) return res.status(404).render('absente',{pageTitle:res.locals.t.missing,trail});
    res.render('zine',{z,trail,pageTitle:z.title});
  }));
  function safeDestination(input) {
    return typeof input==='string' && /^personnel(?:\/archives|\/zines\/mpt-\d{2,8})?(?:\?(?:page=\d+|fait=archive|repris=mpt-\d{2,8}))?$/.test(input) ? input : 'personnel';
  }
  router.get('/personnel/connexion',optional,wrap(async function(req,res) {
    const destination = safeDestination(req.query.suite);
    if (await C.isStaff(services,req)) return res.redirect(req.tenantPath('/'+destination));
    res.render('acces',{mode:'gate',destination,pageTitle:res.locals.t.gate});
  }));
  router.get('/api/personnel/acces',optional,wrap(async function(req,res) {
    res.json({allowed:await C.isStaff(services,req),identifier:req.user ? String(req.user.id) : null});
  }));
  router.use('/personnel',optional,wrap(async function(req,res,next) {
    if (!await C.isStaff(services,req)) {
      const destination = safeDestination('personnel'+(req.url==='/' ? '' : req.url));
      return res.redirect(req.tenantPath('/personnel/connexion?suite='+encodeURIComponent(destination)));
    }
    res.locals.mode = 'staff';
    next();
  }));
  async function registry(req,res,archived) {
    const data = await C.register(db,archived,req.query);
    const ref = req.query.repris;
    const restored = archived && typeof ref==='string' && C.refPattern.test(ref) ? await db.get('SELECT reference FROM zines WHERE reference=$1 AND archived=FALSE',[ref]) : null;
    res.render('registre',{...data,restored,justArchived:!archived && req.query.fait==='archive',pageTitle:archived ? res.locals.t.archive_title : res.locals.t.registry});
  }
  router.get('/personnel',wrap(async(req,res)=>await registry(req,res,false)));
  router.get('/personnel/archives',wrap(async(req,res)=>await registry(req,res,true)));
  router.get('/personnel/zines/:reference',wrap(async function(req,res) {
    const z = await db.get('SELECT * FROM zines WHERE reference=$1 AND archived=FALSE',[req.params.reference]);
    if (!z) return res.status(404).render('absente',{pageTitle:res.locals.t.missing,trail:''});
    res.render('editer',{z,pageTitle:res.locals.t.edit_title,permalink:req.tenantPath('/zines/'+z.reference)});
  }));
  router.use('/api/personnel',function(req,res,next) {
    if (services.admin.isAdmin(req)) return next();
    return services.auth.requireAuth(req,res,next);
  },wrap(async function(req,res,next) {
    if (!await C.isStaff(services,req)) return res.status(403).json({error:res.locals.t.forbidden});
    next();
  }));
  router.post('/api/personnel/zines/:reference/:action',wrap(async function(req,res) {
    const {action,reference} = req.params;
    const data = req.body || {};
    const revision = Number(data.revision);
    if (!['enregistrer','archiver','reactiver'].includes(action) || !C.refPattern.test(reference)) return res.status(404).json({error:res.locals.t.missing});
    if (!Number.isSafeInteger(revision) || revision<1 || revision>2147483647) return res.status(409).json({error:res.locals.t.conflict});
    let z;
    if (action==='enregistrer') {
      const {title,stock,errors} = C.editable(data);
      if (Object.keys(errors).length) return res.status(422).json({fields:Object.fromEntries(Object.entries(errors).map(([k,v])=>[k,res.locals.t[v]]))});
      z = await db.get('UPDATE zines SET title=$1,stock=$2,revision=revision+1,updated_at=NOW() WHERE reference=$3 AND revision=$4 AND archived=FALSE RETURNING reference,revision',[title,stock,reference,revision]);
    } else {
      const archive = action==='archiver';
      z = await db.get('UPDATE zines SET archived=$1,revision=revision+1,updated_at=NOW() WHERE reference=$2 AND revision=$3 AND archived<>$1 RETURNING reference,revision',[archive,reference,revision]);
    }
    if (!z) return res.status(409).json({error:res.locals.t.conflict});
    const go = action==='archiver' ? 'personnel?fait=archive' : action==='reactiver' ? 'personnel/archives?repris='+reference : null;
    res.json({success:true,revision:z.revision,go});
  }));
  router.get('/admin',wrap(async function(req,res) {
    if (!services.admin.isAdmin(req)) return res.redirect(req.tenantPath('/admin/login'));
    const stats = await A.stats(services);
    const recent = await db.all('SELECT reference,title,stock,archived FROM zines ORDER BY updated_at DESC,id LIMIT 5');
    res.render('admin',{stats,recent,section:'dashboard'});
  }));
  router.get('/api/admin/stats',wrap(async(req,res)=>res.json(await A.stats(services))));
  router.get('/api/admin/submissions',function(req,res) { res.json({submissions:[]}); });
  router.get('/api/admin/modules',function(req,res) { res.json({modules:M.modules,settingsFields:M.settingsFields}); });
  router.get('/api/admin/settings',wrap(async(req,res)=>res.json({settings:await A.loadSettings(db)})));
  router.put('/api/admin/settings',wrap(async function(req,res) {
    const {key,value} = req.body || {};
    if (typeof key!=='string' || !/^[a-zA-Z0-9_:-]{1,120}$/.test(key) || typeof value!=='string' || value.length>30000) return res.status(422).json({error:'Le réglage est incorrect ou trop long.'});
    if (key==='personnel_ids' && !/^[a-zA-Z0-9_,;\s-]*$/.test(value)) return res.status(422).json({error:'Séparez les identifiants par des virgules.'});
    if (key.endsWith('_url') && value && !/^https:\/\//.test(value)) return res.status(422).json({error:'Utilisez une adresse HTTPS.'});
    await db.run('INSERT INTO admin_settings (key,value) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value,updated_at=NOW()',[key,value]);
    res.json({success:true});
  }));
  router.get('/admin/reglages',wrap(async function(req,res) {
    res.render('admin-reglages',{section:'reglages',values:await A.loadSettings(db)});
  }));
  router.post('/api/admin/upload',wrap(async function(req,res) {
    const data = req.body && req.body.image;
    if (typeof data!=='string' || data.length>1800000 || !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(data)) return res.status(422).json({error:'Choisissez une image JPEG, PNG ou WebP de moins de 1,3 Mo.'});
    if (!services.media?.uploader?.upload) return res.status(503).json({error:'Le dépôt d’images ne répond pas. Vous pouvez coller une adresse HTTPS.'});
    try {
      const result = await A.limited(services.media.uploader.upload(data,{folder:'couvertures',allowed_formats:['jpg','jpeg','png','webp']}),45000);
      if (!result || !/^https:\/\//.test(result.secure_url)) throw new Error();
      res.json({imageUrl:result.secure_url});
    } catch { res.status(502).json({error:'L’image n’a pas pu être déposée. Réessayez avec un fichier plus léger.'}); }
  }));
  router.post('/api/admin/generate-image',wrap(async function(req,res) {
    const prompt = String(req.body?.prompt || '').trim();
    if (prompt.length<5 || prompt.length>1200) return res.status(422).json({error:'Décrivez le motif en 5 à 1200 caractères.'});
    try {
      const imageUrl = await A.limited(services.ai.generateImage(prompt+' Linogravure en aplats sur papier mat. Aucun texte ni logo.',{aspectRatio:'3:4'}),100000);
      if (!/^https:\/\//.test(imageUrl)) throw new Error();
      res.json({imageUrl});
    } catch { res.status(503).json({error:'La création d’image n’a pas abouti. Réessayez plus tard ou importez un original.'}); }
  }));
  for (const mod of M.modules) {
    const list = async()=>await db.all('SELECT * FROM '+mod.key+' ORDER BY id');
    router.get('/admin/'+mod.key,wrap(async(req,res)=>res.render('admin-'+mod.key,{items:await list(),mod,section:mod.key,adminUser:res.locals.adminUser})));
    router.get('/api/admin/'+mod.key,wrap(async(req,res)=>res.json({[mod.key]:await list()})));
    async function write(req,res,update) {
      let old = null;
      if (update) {
        if (!/^\d{1,9}$/.test(req.params.id)) return res.status(404).json({error:'Fiche introuvable.'});
        old = await db.get('SELECT * FROM '+mod.key+' WHERE id=$1',[req.params.id]);
        if (!old) return res.status(404).json({error:'Fiche introuvable.'});
      }
      try {
        const record = await M.save(db,mod,req.body || {},old);
        if (!record) return res.status(409).json({error:res.locals.t.conflict});
        res.status(update ? 200 : 201).json({[mod.singular]:record});
      } catch (err) {
        if (err.code==='23505' || /duplicate key/i.test(err.message)) return res.status(409).json({error:'Cette référence est déjà utilisée.'});
        if (/^(Renseignez|Le champ|Utilisez|Le stock)/.test(err.message)) return res.status(422).json({error:err.message});
        res.status(503).json({error:'Écriture interrompue. Vérifiez la fiche avant de réessayer.'});
      }
    }
    router.post('/api/admin/'+mod.key,wrap(async(req,res)=>await write(req,res,false)));
    router.put('/api/admin/'+mod.key+'/:id',wrap(async(req,res)=>await write(req,res,true)));
    router.delete('/api/admin/'+mod.key+'/:id',wrap(async function(req,res) {
      if (!/^\d{1,9}$/.test(req.params.id)) return res.status(404).json({error:'Fiche introuvable.'});
      const row = await db.get('DELETE FROM '+mod.key+' WHERE id=$1 RETURNING id',[req.params.id]);
      if (!row) return res.status(404).json({error:'Fiche introuvable.'});
      res.json({success:true});
    }));
  }
  router.use('/api',function(req,res) { res.status(404).json({error:'Ressource introuvable.'}); });
  router.get(/.*/,function(req,res,next) {
    // Let the platform handle unmatched admin paths.
    if (/^\/admin(?:\/|$)/i.test(req.path)) return next();
    return res.redirect(req.tenantPath('/'));
  });
  
// Auto-injected admin page routes for orphaned views
router.get('/admin/posts', async function(req, res) {
  if (!services.admin.isAdmin(req)) return res.redirect('.');
  var items = await db.all('SELECT * FROM posts ORDER BY created_at DESC');
  res.render('admin-posts', { items: items });
});
router.get('/admin/zines', async function(req, res) {
  if (!services.admin.isAdmin(req)) return res.redirect('.');
  var items = await db.all('SELECT * FROM zines ORDER BY created_at DESC');
  res.render('admin-zines', { items: items });
});
  // Catch-all: redirect unknown GET routes to PWA home (prevents "Cannot GET" errors)
  // Only matches GET requests — POST/PUT/DELETE API endpoints are unaffected

// ========== ADMIN BACKEND PAGE ROUTES (auto-injected fallback) ==========
function requireAdmin(req, res, next) {
  if (req.query.admin_token) {
    try {
      var jwt = require('jsonwebtoken');
      var payload = jwt.verify(req.query.admin_token, services.jwtSecret);
      if (payload.admin === true && payload.slug === 'maison-des-petits-tirages') {
        // Set self-verifying JWT cookie — works across all replicas without Redis
        try {
          var adminJwt = jwt.sign({ admin: true, slug: 'maison-des-petits-tirages', userId: payload.userId || 0 }, services.jwtSecret, { expiresIn: '24h' });
          res.cookie('pwa_admin_maison-des-petits-tirages', adminJwt, {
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
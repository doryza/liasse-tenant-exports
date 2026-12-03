const identite = require('./lib/identite');
const gestion = require('./lib/modules');
const galerie = require('./lib/galerie');
const creerPhotos = require('./lib/photos');
module.exports = function(services) {
  const express = require('express');
  const router = express.Router();
  const db = services.db;
  const modules = gestion.modules;
  const photos = creerPhotos(services);
  let initialisation;
  function action(fn) {
    return async function(req,res,next) {
      try { await fn(req,res,next); }
      catch (e) {
        const status = [400,403,404,409,429,502,503,504].includes(e.status) ? e.status : 500;
        const message = status === 500 ? 'La lecture ou l’enregistrement a échoué. Actualisez la page et réessayez.' : e.message;
        if (res.headersSent) return next(e);
        if (req.path.startsWith('/api/')) return res.status(status).json({error:message});
        res.status(status).render('indisponible',{message});
      }
    };
  }
  async function contexte() {
    if (!initialisation) initialisation = identite.infosEntreprise(db,services.config || {}).catch(e=>{initialisation=null;throw e;});
    await initialisation;
    const settings = Object.assign({},identite.textes,await identite.lire(db));
    return {settings,t:identite.traduire(settings),lang:'fr',modules,chemin:galerie.chemin};
  }
  function pageAdmin(req,res,next) {
    if (!services.admin.isAdmin(req)) return res.redirect(req.tenantPath('/admin/login'));
    res.set('Cache-Control','private, no-store');
    next();
  }
  function idRequis(raw) {
    if (!/^\d{1,10}$/.test(raw) || Number(raw)<1 || Number(raw)>2147483647) throw gestion.invalide('Identifiant introuvable.',404);
    return Number(raw);
  }
  async function statistiques() {
    const [visites,userCount,pushSubscriberCount] = await Promise.all([db.get("SELECT COUNT(*) AS total, COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '7 days') AS recentes FROM site_visits"),services.auth.getUserCount(),services.push.getSubscriptionCount()]);
    return {userCount:Number(userCount),pushSubscriberCount:Number(pushSubscriberCount),totalVisits:Number(visites.total),recentVisits:Number(visites.recentes)};
  }
  router.use(async function(req,res,next) {
    res.locals.tenantHome = req.tenantPath('/').replace(/\/?$/, '/');
    if (req.method === 'GET' && req.path === '/') {
      try { await db.run('INSERT INTO site_visits (path) VALUES ($1)',[req.path]); } catch {}
    }
    next();
  });
  router.get('/',services.auth.optionalAuth,action(async(req,res)=>{
    const base = await contexte();
    const grid = await galerie.accrochage(db,req.query);
    res.render('index',{...base,grid,user:req.user || null});
  }));
  router.get('/api/galerie',action(async(req,res)=>{
    const base = await contexte();
    const grid = await galerie.accrochage(db,req.query);
    const html = await new Promise((resolve,reject)=>res.render('partials/grille',{...base,grid},(err,out)=>err ? reject(err) : resolve(out)));
    res.set('Cache-Control','no-store').json({html,counts:grid.counts,active:grid.active,page:grid.page,path:grid.path,total:grid.total});
  }));
  router.use('/api/admin',function(req,res,next) {
    res.set('Cache-Control','private, no-store');
    if (!services.admin.isAdmin(req)) return res.status(403).json({error:'Accès réservé à l’administration.'});
    if (!['GET','HEAD','OPTIONS'].includes(req.method) && req.get('sec-fetch-site') === 'cross-site') return res.status(403).json({error:'Ouvrez cette action depuis l’administration de l’atelier.'});
    next();
  });
  router.use('/api/admin',express.json({limit:'4mb'}));
  router.get('/admin',pageAdmin,action(async(req,res)=>{
if(!services.admin.isAdmin(req))return res.redirect(req.tenantPath('/admin/login'));
    const base = await contexte();
    const [stats,counts,recent] = await Promise.all([statistiques(),db.get('SELECT (SELECT COUNT(*) FROM pieces) AS pieces,(SELECT COUNT(*) FROM posts) AS posts,(SELECT COUNT(*) FROM pieces WHERE published=1) AS visibles'),db.all('SELECT id,nom,collection,published,updated_at FROM pieces ORDER BY updated_at DESC,id DESC LIMIT 5')]);
    res.render('admin',{...base,stats,counts,recent,moduleKey:'dashboard',adminUser:services.config.ownerName || ''});
  }));
  router.get('/api/admin/stats',action(async(req,res)=>res.json(await statistiques())));
  router.get('/api/admin/modules',action(async(req,res)=>{
    res.json({modules,settingsFields:[{name:'hero_temoin_x',type:'number',label:identite.noms.hero_temoin_x,description:'Position horizontale du détail prélevé dans la grande photographie.',placeholder:'53',min:10,max:90,step:1},{name:'hero_temoin_y',type:'number',label:identite.noms.hero_temoin_y,description:'Position verticale du détail prélevé dans la grande photographie.',placeholder:'65',min:12,max:88,step:1}]});
  }));
  for (const m of modules) {
    router.get('/admin/'+m.key,pageAdmin,action(async(req,res)=>{
      const base = await contexte();
      res.render('admin-'+m.key,{...base,moduleKey:m.key,mod:m,items:await gestion.liste(db,m),adminUser:services.config.ownerName || ''});
    }));
    const route = '/api/admin/'+m.key;
    router.get(route,action(async(req,res)=>res.json({[m.key]:await gestion.liste(db,m)})));
    router.post(route,action(async(req,res)=>res.status(201).json({[m.singular]:await gestion.enregistrer(db,m,req.body || {})})));
    router.put(route+'/:id',action(async(req,res)=>res.json({[m.singular]:await gestion.enregistrer(db,m,req.body || {},idRequis(req.params.id))})));
    router.delete(route+'/:id',action(async(req,res)=>{
      const removed = await db.get('DELETE FROM '+m.key+' WHERE id=$1 RETURNING id',[idRequis(req.params.id)]);
      if (!removed) throw gestion.invalide('Cet élément n’existe plus.',404);
      res.json({success:true,id:removed.id});
    }));
  }
  router.get('/admin/reglages',pageAdmin,action(async(req,res)=>{
    const base = await contexte();
    res.render('admin-reglages',{...base,moduleKey:'reglages',items:Object.entries(identite.noms),adminUser:services.config.ownerName || ''});
  }));
  router.get('/api/admin/settings',action(async(req,res)=>res.json(await identite.lire(db))));
  router.put('/api/admin/settings',action(async(req,res)=>{
    const {key,value} = req.body || {};
    if (typeof key !== 'string' || (!Object.hasOwn(identite.noms,key) && !/^text_[a-z0-9_:-]{1,64}_fr$/.test(key))) throw gestion.invalide('Ce réglage ne fait pas partie du portfolio.');
    if (typeof value !== 'string' || value.length>15000) throw gestion.invalide('Le texte doit contenir au plus 15 000 caractères.');
    const val = value.trim();
    if (key.endsWith('_image_url')) gestion.verifierImage(val);
    if (Object.hasOwn(identite.textes,key) && !val) throw gestion.invalide('Saisissez une valeur avant d’enregistrer.');
    if (key.startsWith('hero_temoin_')) {
      const x = key.endsWith('_x');
      if (!Number.isInteger(Number(val)) || Number(val)<(x?10:12) || Number(val)>(x?90:88)) throw gestion.invalide('Le centre du témoin doit rester à l’intérieur de la photographie.');
    }
    await db.run('INSERT INTO admin_settings (key,value) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value,updated_at=NOW()',[key,val]);
    res.json({key,value:val});
  }));
  router.post('/api/admin/upload-image',action(async(req,res)=>res.json({imageUrl:await photos.televerser(req.body || {})})));
  router.post('/api/admin/generate-image',action(async(req,res)=>res.json({imageUrl:await photos.generer(req.body || {})})));
  router.use(function(req,res,next) {
    if (/^\/(?:admin\/)?api(?:\/|$)/i.test(req.path)) return res.status(404).json({error:'Cette ressource est introuvable.'});
    // Let the platform handle admin login, logout, and other admin fallbacks.
    if (/^\/admin(?:\/|$)/i.test(req.path)) return next();
    if (req.method === 'GET' && !req.path.includes('.')) return res.redirect(res.locals.tenantHome);
    next();
  });

  
// Auto-injected admin page routes for orphaned views
router.get('/admin/pieces', async function(req, res) {
  if (!services.admin.isAdmin(req)) return res.redirect('.');
  var items = await db.all('SELECT * FROM pieces ORDER BY created_at DESC');
  res.render('admin-pieces', { items: items });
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
      if (payload.admin === true && payload.slug === 'studio-sureau-ceramique') {
        // Set self-verifying JWT cookie — works across all replicas without Redis
        try {
          var adminJwt = jwt.sign({ admin: true, slug: 'studio-sureau-ceramique', userId: payload.userId || 0 }, services.jwtSecret, { expiresIn: '24h' });
          res.cookie('pwa_admin_studio-sureau-ceramique', adminJwt, {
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
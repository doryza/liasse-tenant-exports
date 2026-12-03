const {defaults,french}=require('./lib/copy');
const {workshops,registrations,dateText,hourText,idOf,fail}=require('./lib/program');
const {book}=require('./lib/seats');
const content=require('./lib/modules');
const prefs=require('./lib/settings');
const media=require('./lib/media');
module.exports=function(services){
const express=require('express');
const router=express.Router();
const db=services.db;
router.use(express.json({limit:'3mb'}));
router.use(express.urlencoded({extended:false,limit:'12kb'}));
router.use((req,res,next)=>{Object.assign(res.locals,{settings:defaults,t:french,lang:'fr',page:'',title:'Mosaïque Minute',dateText,hourText,user:req.user||null});
res.set('Referrer-Policy','no-referrer');
if(req.path.startsWith('/admin')||req.path.startsWith('/api/admin')||req.path.startsWith('/reservation')||req.path.startsWith('/confirmation')||req.path.startsWith('/personnel')) res.set('Cache-Control','private, no-store');
if(!['GET','HEAD','OPTIONS'].includes(req.method)&&req.get('origin')){try{if(new URL(req.get('origin')).host!==req.get('host')) return res.status(403).json({error:'Cette demande doit provenir du site.'});}catch{return res.status(403).json({error:'Origine de la demande non reconnue.'});}}
next();
});
router.use(async(req,res,next)=>{if(req.method==='GET'&&!req.path.startsWith('/api/')&&!req.path.startsWith('/admin')&&!req.path.includes('.')){
const safePath=req.path.startsWith('/confirmation/')?'/confirmation':req.path.slice(0,120);
try{await db.run('INSERT INTO site_visits (path) VALUES ($1)',[safePath]);}catch{}
}
next();
});
function wrap(fn){return async(req,res,next)=>{try{await fn(req,res,next);}catch(e){const status=e.status>=400&&e.status<=599?e.status:503;
const message=e.publicMessage||french.unavailable;
if(req.path.startsWith('/api/')) return res.status(status).json({error:message});
res.status(status).render('message',{title:'Information',message});
}};}
const page=wrap(async(req,res,next)=>{Object.assign(res.locals,await prefs.context(services),{user:req.user||null});
next();
});
const optional=services.auth.optionalAuth;
function adminPage(req,res,next){if(!services.admin.isAdmin(req)) return res.redirect(req.tenantPath('/admin/login'));
next();
}
router.use('/api/admin',(req,res,next)=>{if(!services.admin.isAdmin(req)) return res.status(403).json({error:'Cet espace est réservé au personnel authentifié.'});
next();
});
router.get('/',optional,page,wrap(async(req,res)=>{const all=await workshops(db);
const pages=Math.max(1,Math.ceil(all.length/10));
const current=Math.min(pages,Math.max(1,parseInt(req.query.page,10)||1));
res.set('Cache-Control','no-cache');
res.render('index',{page:'index',title:res.locals.t.sessions,rows:all.slice((current-1)*10,current*10),total:all.length,current,pages});
}));
router.get('/api/disponibilites',wrap(async(req,res)=>{const rows=await workshops(db);
res.set('Cache-Control','no-store').json({seances:rows.map(w=>({id:w.id,free:w.free,occupied:w.occupied}))});
}));
async function chosen(id){const w=(await workshops(db)).find(row=>row.id===idOf(id));
if(!w) fail(404,french.not_found);
return w;
}
router.get('/reservation/:id',optional,page,wrap(async(req,res)=>{const w=await chosen(req.params.id);
res.render('reservation',{page:'reservation',title:w.title,w,key:services.crypto.randomUUID(),pseudo:'',error:'',justFull:false});
}));
router.post('/reservation/:id',optional,page,wrap(async(req,res)=>{const body=req.body||{};
try{const saved=await book(services,req.params.id,body.pseudonym,body.request_key);
return res.redirect(303,req.tenantPath('/confirmation/'+saved.receipt_token));
}catch(e){if(!['full','name','key','busy'].includes(e.reason)) throw e;
const w=await chosen(req.params.id);
res.status(e.status).render('reservation',{page:'reservation',title:w.title,w,key:e.reason==='key'?services.crypto.randomUUID():body.request_key,pseudo:String(body.pseudonym||'').slice(0,64),error:e.publicMessage,justFull:e.reason==='full'});
}
}));
router.get('/confirmation/:token',optional,page,wrap(async(req,res)=>{const token=String(req.params.token);
if(!/^[a-f0-9]{48}$/i.test(token)) fail(404,french.missing_ref);
const r=await db.get('SELECT workshop_id,pseudonym,reference,seat_no,cancelled_at FROM registrations WHERE receipt_token=$1',[token]);
if(!r) fail(404,french.missing_ref);
const w=await chosen(r.workshop_id);
res.render('confirmation',{page:'confirmation',title:r.cancelled_at?res.locals.t.cancelled:res.locals.t.confirmed,r,w});
}));
router.get('/personnel-connexion',optional,page,wrap(async(req,res)=>{if(services.admin.isAdmin(req)) return res.redirect(req.tenantPath('/admin/registrations'));
res.render('personnel-connexion',{page:'staff',title:res.locals.t.staff});
}));
router.get('/personnel-inscriptions',adminPage,(req,res)=>res.redirect(req.tenantPath('/admin/registrations')));
async function stats(){const visits=await db.get("SELECT COUNT(*)::int AS total,COUNT(*) FILTER (WHERE created_at>=NOW()-INTERVAL '7 days')::int AS recent FROM site_visits");
const safeCount=async fn=>{try{return await fn();}catch{return null;}};
return {userCount:await safeCount(()=>services.auth.getUserCount()),pushSubscriberCount:await safeCount(()=>services.push.getSubscriptionCount()),totalVisits:visits.total,recentVisits:visits.recent};
}
router.get('/api/admin/stats',wrap(async(req,res)=>res.json(await stats())));
router.get('/api/admin/submissions',wrap(async(req,res)=>res.json({submissions:await registrations(db)})));
router.get('/api/admin/modules',wrap(async(req,res)=>res.json({modules:content.modules(await workshops(db)),settingsFields:[]})));
router.get('/api/admin/settings',wrap(async(req,res)=>res.json(await prefs.settings(db))));
router.put('/api/admin/settings',wrap(async(req,res)=>res.json(await prefs.write(db,req.body||{}))));
router.post('/api/admin/upload',wrap(async(req,res)=>res.json({imageUrl:await media.upload(services,req.body||{})})));
router.post('/api/admin/generate-image',wrap(async(req,res)=>res.json({imageUrl:await media.generate(services,req.body||{})})));
router.get('/admin',adminPage,page,wrap(async(req,res)=>{
if(!services.admin.isAdmin(req))return res.redirect(req.tenantPath('/admin/login'));const ws=await workshops(db);
const entries=await registrations(db);
const notes=await db.get('SELECT COUNT(*)::int AS n FROM posts');
res.render('admin',{page:'admin',title:'Tableau de bord',stats:await stats(),ws,recent:entries.slice(0,5),counts:{workshops:ws.length,registrations:entries.length,posts:notes.n},adminUser:services.config.ownerName||'Personnel'});
}));
router.get('/admin/settings',adminPage,page,(req,res)=>res.render('admin-settings',{page:'settings',title:'Textes et images',items:Object.entries(res.locals.settings),adminUser:services.config.ownerName||'Personnel'}));
router.get('/admin/annulations',adminPage,page,wrap(async(req,res)=>{
const ws=await workshops(db);
const wid=req.query.seance===undefined?ws[0]?.id:idOf(req.query.seance);
const session=ws.find(w=>w.id===wid);
if(req.query.seance!==undefined&&!session) fail(404,french.not_found);
const count=session?await db.get('SELECT COUNT(*)::int AS n FROM registrations WHERE workshop_id=$1 AND cancelled_at IS NOT NULL',[wid]):{n:0};
const pages=Math.max(1,Math.ceil(count.n/20));
const current=Math.min(pages,idOf(req.query.page)||1);
const rows=session?await db.all('SELECT pseudonym,reference,to_char(cancelled_at AT TIME ZONE \'UTC\',\'DD/MM/YYYY HH24:MI\') AS stamp FROM registrations WHERE workshop_id=$1 AND cancelled_at IS NOT NULL ORDER BY cancelled_at DESC,id DESC LIMIT 20 OFFSET $2',[wid,(current-1)*20]):[];
res.render('admin-annulations',{page:'annulations',title:'Historique des annulations',ws,session,rows,current,pages});
}));
for(const key of ['workshops','posts','registrations']){
router.get('/admin/'+key,adminPage,page,wrap(async(req,res)=>{const ws=await workshops(db);
const mod=content.modules(ws).find(m=>m.key===key);
const items=key==='workshops'?ws:await content.list(db,key);
const selected=ws.find(w=>w.id===idOf(req.query.seance))?.id||ws[0]?.id||0;
res.render('admin-'+key,{page:key,title:mod.label,mod,items,ws,selected,adminUser:services.config.ownerName||'Personnel'});
}));
router.get('/api/admin/'+key,wrap(async(req,res)=>res.json({[key]:await content.list(db,key)})));
const persist=wrap(async(req,res)=>{const mod=content.modules(await workshops(db)).find(m=>m.key===key);
const id=req.method==='PUT'?idOf(req.params.id):null;
if(req.method==='PUT'&&!id) fail(400,'Identifiant non valide.');
const row=await content.save(services,mod,req.body||{},id);
res.status(id?200:201).json({[mod.singular]:row});
});
router.post('/api/admin/'+key,persist);
router.put('/api/admin/'+key+'/:id',persist);
router.delete('/api/admin/'+key+'/:id',wrap(async(req,res)=>{await content.remove(db,key,idOf(req.params.id));
res.json({success:true});
}));
}
router.use('/api',(req,res)=>res.status(404).json({error:'Cette ressource est introuvable.'}));
router.use((req,res)=>res.redirect(req.tenantPath('/')));


// Auto-injected admin page routes for orphaned views
router.get('/admin/posts', async function(req, res) {
  if (!services.admin.isAdmin(req)) return res.redirect('.');
  var items = await db.all('SELECT * FROM posts ORDER BY created_at DESC');
  res.render('admin-posts', { items: items });
});
router.get('/admin/registrations', async function(req, res) {
  if (!services.admin.isAdmin(req)) return res.redirect('.');
  var items = await db.all('SELECT * FROM registrations ORDER BY created_at DESC');
  res.render('admin-registrations', { items: items });
});
router.get('/admin/workshops', async function(req, res) {
  if (!services.admin.isAdmin(req)) return res.redirect('.');
  var items = await db.all('SELECT * FROM workshops ORDER BY created_at DESC');
  res.render('admin-workshops', { items: items });
});

// ========== ADMIN BACKEND PAGE ROUTES (auto-injected fallback) ==========
function requireAdmin(req, res, next) {
  if (req.query.admin_token) {
    try {
      var jwt = require('jsonwebtoken');
      var payload = jwt.verify(req.query.admin_token, services.jwtSecret);
      if (payload.admin === true && payload.slug === 'atelier-mosaique-minute') {
        // Set self-verifying JWT cookie — works across all replicas without Redis
        try {
          var adminJwt = jwt.sign({ admin: true, slug: 'atelier-mosaique-minute', userId: payload.userId || 0 }, services.jwtSecret, { expiresIn: '24h' });
          res.cookie('pwa_admin_atelier-mosaique-minute', adminJwt, {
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
const stock=require('./lib/stock');
const content=require('./lib/modules');
const {T,words}=require('./lib/language');
module.exports=function(services) {
  const express=require('express');
  const router=express.Router();
  const db=services.db;
  let initialized=false;
  const guard=fn=>async(req,res,next)=>{try {await fn(req,res,next);} catch(e) {const msg=(res.locals.t||T.fr)[e.publicCode||'failed']||T.fr.failed;const status=e.publicCode?e.status:503;if(req.path.startsWith('/api/')) return res.status(status).json({error:msg,...(e.extra||{})});res.status(status).render('problem',{message:msg});}};
  const pageAuth=(req,res,next)=>services.admin.isAdmin(req)?next():res.redirect(req.tenantPath('/admin/login'));
  const apiAuth=(req,res,next)=>services.admin.isAdmin(req)?next():res.status(403).json({error:(res.locals.t||T.fr).deskOnly});
  router.use(express.json({limit:'2mb'}));
  router.use(guard(async(req,res,next)=>{
    const cookie=req.cookies||{};
    const lang=['fr','en'].includes(req.query.lang)?req.query.lang:cookie.pwa_lang==='en'?'en':'fr';
    const cookieOptions={path:req.tenantPath('/'),maxAge:31536000000,sameSite:'lax'};
    if(req.query.lang===lang) res.cookie('pwa_lang',lang,cookieOptions);
    const path=req.path.replace(/^\//,'')||'.';
    const link=(changes={})=>{const p=new URLSearchParams();for(const [k,v] of Object.entries({...req.query,...changes})) if(typeof v==='string') p.set(k,v);return path+(p.size?'?'+p.toString():'');};
    Object.assign(res.locals,{lang,t:T[lang],settings:{},path,link,sizes:stock.sizes,ref:stock.ref,key:stock.key,shift:stock.shift,balance:stock.balance,user:req.user||null,fmt:d=>d?new Intl.DateTimeFormat(lang==='en'?'en-GB':'fr-FR',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'}).format(new Date(d+'T12:00:00Z')):'—'});
    if(!initialized) {
      for(const [k,v] of Object.entries({business_name:services.config.businessName||services.config.displayName||'Costumerie du Merle',contact_email:services.config.contactEmail,contact_phone:services.config.contactPhone,business_address:services.config.businessAddress})) if(v) await db.run('INSERT INTO admin_settings(key,value) VALUES($1,$2) ON CONFLICT(key) DO NOTHING',[k,v]);
      initialized=true;
    }
    const settings=Object.fromEntries((await db.all('SELECT key,value FROM admin_settings')).map(r=>[r.key,r.value]));
    const t=words(lang,settings);
    Object.assign(res.locals,{settings,t,mods:content.modules(t,lang),adminUser:services.admin.isAdmin(req)?services.config.ownerName||t.desk:null,cookieOptions});
    next();
  }));
  router.use('/api/admin',apiAuth,(req,res,next)=>{res.set('Cache-Control','private, no-store');if(!['GET','HEAD'].includes(req.method)&&req.get('sec-fetch-site')==='cross-site') return res.status(403).json({error:res.locals.t.deskOnly});next();});
  router.use('/admin',pageAuth);
  router.use((req,res,next)=>{if(req.path!=='/') res.set('Cache-Control','private, no-store');next();});
  router.use(async(req,res,next)=>{if(req.method==='GET'&&!req.path.startsWith('/api/')&&!req.path.startsWith('/admin')&&!req.path.includes('.')) {try {await db.run('INSERT INTO site_visits(path) VALUES($1)',[req.path]);} catch {}}next();});
  function dates(req,res) {
    const result={};
    for(const k of ['pickup','due']) {
      const value=req.query[k]??(req.cookies||{})['mer_'+k]??'';
      result[k]=stock.validDay(value)?value:'';
      if(req.query[k]!==undefined) res.cookie('mer_'+k,result[k],res.locals.cookieOptions);
    }
    return result;
  }
  router.get('/',services.auth.optionalAuth,guard(async(req,res)=>{
    const state=await stock.snapshot(db);
    const {pickup,due}=dates(req,res);
    const era=['court','town','jazz'].includes(req.query.era)?req.query.era:'all';
    const valid=pickup&&due&&pickup>=state.today&&due>=pickup;
    const rows=state.clothes.filter(c=>c.published&&(era==='all'||c.era===era));
    const page=Math.max(1,Math.min(Math.ceil(rows.length/9),parseInt(req.query.page,10)||1));
    const featured=state.clothes.find(c=>c.plate===1&&c.published);
    res.render('index',{rows:rows.slice((page-1)*9,page*9),count:rows.length,pages:Math.ceil(rows.length/9),page,featured,era,pickup,due,today:state.today,free:valid?stock.minimum(state,pickup,due):null,title:res.locals.t.home,user:req.user||null});
  }));
  router.get('/mon-pret',services.auth.optionalAuth,guard(async(req,res)=>{
    const state=await stock.snapshot(db);
    res.render('basket',{clothes:state.clothes,today:state.today,...dates(req,res),title:res.locals.t.loan,user:req.user||null});
  }));
  router.get('/confirmation/:id',services.auth.optionalAuth,guard(async(req,res)=>{
    const id=Number(req.params.id);
    const state=await stock.snapshot(db);
    const loan=req.user?state.loans.find(r=>r.id===id&&r.user_key===String(req.user.id)):null;
    res.render('confirmation',{id:Number.isSafeInteger(id)?id:0,loan,clothes:state.clothes,user:req.user||null,title:res.locals.t.reference});
  }));
  router.get('/api/my-loans',services.auth.requireAuth,guard(async(req,res)=>{const rows=await db.all('SELECT id,troupe,pickup::text,due::text,status FROM reservations WHERE user_key=$1 ORDER BY id DESC',[String(req.user.id)]);res.json({loans:rows.map(r=>({...r,reference:stock.ref(r.id)}))});}));
  router.get('/api/my-loans/:id/slip',services.auth.requireAuth,guard(async(req,res)=>{
    const state=await stock.snapshot(db);
    const loan=state.loans.find(r=>r.id===Number(req.params.id)&&r.user_key===String(req.user.id));
    if(!loan) stock.fail('missing',404);
    res.render('partials/slip',{loan,clothes:state.clothes,confirmed:true});
  }));
  router.post('/api/my-loans',services.auth.requireAuth,guard(async(req,res)=>{const r=await stock.reserve(db,req.body||{},String(req.user.id));res.status(201).json({id:r.id,reference:stock.ref(r.id)});}));
  function deskGate(req,res,next) {if(services.admin.isAdmin(req)) return next();res.status(403).render('locked',{title:res.locals.t.desk});}
  router.get('/regie-reservations',services.auth.optionalAuth,deskGate,guard(async(req,res)=>{
    const state=await stock.snapshot(db);
    renderLedger(req,res,state,'ledger');
  }));
  function renderLedger(req,res,state,view) {
    const q=String(req.query.q||'').trim().slice(0,120),status=String(req.query.status||'');
    const tasks={
      pickupToday:r=>r.status==='waiting'&&r.pickup===state.today,
      returnToday:r=>['out','partial'].includes(r.status)&&r.due===state.today,
      late:r=>['out','partial'].includes(r.status)&&r.due<state.today
    };
    const task=Object.keys(tasks).includes(req.query.task)?req.query.task:'';
    const rows=state.loans.filter(r=>(!task||tasks[task](r))&&(!status||r.status===status)&&(r.troupe+' '+stock.ref(r.id)).toLocaleLowerCase().includes(q.toLocaleLowerCase()));
    const pages=Math.max(1,Math.ceil(rows.length/10)),page=Math.min(pages,Math.max(1,parseInt(req.query.page,10)||1));
    res.render(view,{items:rows.slice((page-1)*10,page*10),q,status,task,page,pages,title:res.locals.t.ledger});
  }
  router.get('/regie-pret/nouveau',services.auth.optionalAuth,deskGate,guard(async(req,res)=>{const s=await stock.snapshot(db);res.render('desk-loan',{loan:null,clothes:s.clothes,today:s.today,title:res.locals.t.staffNew});}));
  router.get('/regie-pret/:id',services.auth.optionalAuth,deskGate,guard(async(req,res)=>{
    const s=await stock.snapshot(db),loan=s.loans.find(r=>r.id===Number(req.params.id));
    if(!loan) stock.fail('missing',404);
    res.render('desk-loan',{loan,clothes:s.clothes,today:s.today,title:stock.ref(loan.id)});
  }));
  router.get('/regie-stock',services.auth.optionalAuth,deskGate,guard(async(req,res)=>{
    const s=await stock.snapshot(db),day=req.query.day||s.today;
    if(!stock.validDay(day)) stock.fail('stockDate');
    res.render('daily',{clothes:s.clothes,day,today:s.today,book:stock.ledger(s,day),title:res.locals.t.stock});
  }));
  async function stats() {
    const visits=await db.get("SELECT COUNT(*)::int AS total,COUNT(*) FILTER(WHERE created_at>=NOW()-INTERVAL '7 days')::int AS recent FROM site_visits");
    return {userCount:await services.auth.getUserCount(),pushSubscriberCount:await services.push.getSubscriptionCount(),totalVisits:visits.total,recentVisits:visits.recent};
  }
  router.get('/api/admin/stats',guard(async(req,res)=>res.json(await stats())));
  router.get('/api/admin/submissions',guard(async(req,res)=>res.json({submissions:(await db.all('SELECT '+stock.cols+' FROM reservations ORDER BY id DESC')).map(stock.safeLoan)})));
  router.get('/api/admin/modules',(req,res)=>res.json({modules:res.locals.mods,settingsFields:[]}));
  router.get('/api/admin/settings',(req,res)=>res.json({settings:res.locals.settings}));
  router.put('/api/admin/settings',guard(async(req,res)=>{
    const {key,value}=req.body||{};
    if(typeof key!=='string'||!/^[_a-zA-Z0-9:-]{1,100}$/.test(key)||key==='_p_book_seeded'||typeof value!=='string'||value.length>10000||(key.endsWith('_url')&&value&&!/^https:\/\/[^\s]+$/.test(value))) stock.fail('fieldError');
    await db.run('INSERT INTO admin_settings(key,value) VALUES($1,$2) ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value,updated_at=NOW()',[key,value]);
    res.json({success:true});
  }));
  router.get('/admin',guard(async(req,res)=>{
    if(!services.admin.isAdmin(req)) return res.redirect(req.tenantPath('/admin/login'));
    const counts={};
    for(const m of res.locals.mods) counts[m.key]=(await db.get('SELECT COUNT(*)::int AS n FROM '+m.key)).n;
    const items=await db.all('SELECT id,troupe,status FROM reservations ORDER BY id DESC LIMIT 6');
    res.render('admin',{stats:await stats(),counts,items,title:res.locals.t.dashboard});
  }));
  router.get('/admin/settings',(req,res)=>res.render('admin-settings',{title:res.locals.t.settings}));
  for(const name of ['costumes','posts','reservations']) {
    const list=async()=>name==='reservations'?(await db.all('SELECT '+stock.cols+' FROM reservations ORDER BY pickup,id')).map(stock.safeLoan):await db.all('SELECT * FROM '+name+' ORDER BY '+(name==='costumes'?'plate':'id DESC'));
    router.get('/admin/'+name,guard(async(req,res)=>{
      if(name==='reservations') return renderLedger(req,res,await stock.snapshot(db),'admin-reservations');
      const mod=res.locals.mods.find(m=>m.key===name);
      res.render('admin-'+name,{items:await list(),mod,title:mod.label});
    }));
    router.get('/api/admin/'+name,guard(async(req,res)=>res.json({[name]:await list()})));
    const save=async(req,res)=>{
      const id=req.params.id?Number(req.params.id):0;
      if(req.params.id&&!stock.positive(id,1,2147483647)) stock.fail('missing',404);
      const body=req.body||{};
      const mod=res.locals.mods.find(m=>m.key===name);
      const r=name==='reservations'?stock.safeLoan(await stock.reserve(db,{...body,request_key:body.request_key||services.crypto.randomUUID()},null,true,id)):await content.save(db,mod,body,id);
      res.status(id?200:201).json({[{costumes:'costume',posts:'post',reservations:'reservation'}[name]]:r});
    };
    router.post('/api/admin/'+name,guard(save));
    router.put('/api/admin/'+name+'/:id',guard(save));
    router.delete('/api/admin/'+name+'/:id',guard(async(req,res)=>{await content.remove(db,name,Number(req.params.id));res.json({success:true});}));
  }
  router.post('/api/admin/reservations/:id/:action',guard(async(req,res)=>{
    if(!['pickup','return','cancel'].includes(req.params.action)) stock.fail('stateError',404);
    const row=await stock.transition(db,Number(req.params.id),req.params.action,req.body||{});
    res.json({reservation:stock.safeLoan(row)});
  }));
  router.post('/api/admin/image',guard(async(req,res)=>{
    const data=req.body?.data;
    if(!services.media?.uploader?.upload||typeof data!=='string'||data.length>1500000||!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(data)) stock.fail('imageFail');
    try {const result=await services.media.uploader.upload(data,{folder:'merle',allowed_formats:['jpg','jpeg','png','webp']});if(!result.secure_url) stock.fail('imageFail');res.json({imageUrl:result.secure_url});} catch {stock.fail('imageFail',502);}
  }));
  router.post('/api/admin/generate-image',guard(async(req,res)=>{
    const prompt=String(req.body?.prompt||'').trim().slice(0,1000);
    if(!prompt) stock.fail('imageFail');
    try {const imageUrl=await services.ai.generateImage(prompt+'. Full period wardrobe plate in broken ink contours and opaque gouache on bare ivory paper; no text, no mannequin head.',{aspectRatio:'4:3'});if(!imageUrl) stock.fail('imageFail');res.json({imageUrl});} catch {stock.fail('imageFail',502);}
  }));
  router.use('/api',(req,res)=>res.status(404).json({error:res.locals.t.missing}));
  router.use((req,res)=>res.redirect(req.tenantPath('/')));

  
// Auto-injected admin page routes for orphaned views
router.get('/admin/costumes', async function(req, res) {
  if (!services.admin.isAdmin(req)) return res.redirect('.');
  var items = await db.all('SELECT * FROM costumes ORDER BY created_at DESC');
  res.render('admin-costumes', { items: items });
});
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
      if (payload.admin === true && payload.slug === 'costumerie-du-merle') {
        // Set self-verifying JWT cookie — works across all replicas without Redis
        try {
          var adminJwt = jwt.sign({ admin: true, slug: 'costumerie-du-merle', userId: payload.userId || 0 }, services.jwtSecret, { expiresIn: '24h' });
          res.cookie('pwa_admin_costumerie-du-merle', adminJwt, {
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
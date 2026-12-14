const T = require('./lib/i18n');
const Copy = require('./lib/copy');

/**
 * The platform gives every request a tenantPath() that is right on custom
 * domains and under /pwa/<slug>. Fall back to the mount path when it is absent
 * (sandbox harnesses) so a missing helper can never take the page down.
 */
function tenantPath(req, target) {
  if (typeof req.tenantPath === 'function') return req.tenantPath(target);
  return String(req.baseUrl || '').replace(/\/$/, '') + target;
}

module.exports = function (services) {
  const express = require('express');
  // Strict routing: /en/ is canonical and /en 301s to it without looping.
  const router = express.Router({ strict: true });
  const copy = Copy(services);

  router.use(express.json({ limit: '64kb' }));

  function fail(req, res, e) {
    const code = e.code && T.fr[e.code] ? e.code : 'server_error';
    const status = e.status || 500;
    if (status >= 500) console.error('[promodollars] ', e.message);
    const t = res.locals.t || T.fr;
    if (req.path.startsWith('/api/')) return res.status(status).json({ error: t[code] || t.server_error, code });
    return res.status(status).render('error', { errorText: t[code] || t.server_error });
  }
  const wrap = (fn) => async (req, res, next) => { try { await fn(req, res, next); } catch (e) { fail(req, res, e); } };

  // The public homepage fallback bypasses all account and owner middleware.
  const ledger = require('./lib/ledger')(services);
  router.get('/api/ledger-total', wrap(async (_req, res) => {
    res.set('Cache-Control', 'no-store, no-transform');
    const snapshot = await ledger();
    if (!snapshot) return res.status(503).json({ error: 'unavailable' });
    res.json(snapshot);
  }));

  // --- Request context ----------------------------------------------------
  router.use(wrap(async (req, res, next) => {
    const q = req.query.lang;
    const lang = (q === 'en' || q === 'fr') ? q
      : /^\/en(\/|$)/.test(req.path) ? 'en'
        : (req.cookies && req.cookies.pwa_lang === 'en' && req.path.startsWith('/admin')) ? 'en' : 'fr';
    if (q === 'en' || q === 'fr') res.cookie('pwa_lang', lang, { maxAge: 365 * 86400000, path: tenantPath(req, '/'), sameSite: 'lax', secure: true });
    req.lang = lang;
    const words = await copy.load();
    Object.assign(res.locals, {
      lang, t: T[lang], tenantRoot: tenantPath(req, '/'), words,
      word: (key) => words[key + '_' + lang] || words[key + '_fr'] || '',
      wordKey: (key) => key + '_' + lang,
      currentYear: new Date().getFullYear(),
      homeHref: lang === 'en' ? 'en/' : '.',
      otherLangHref: lang === 'en' ? '.?lang=fr' : 'en/?lang=en',
    });
    try { res.locals.isOwner = !!services.admin.isAdmin(req); } catch (e) { res.locals.isOwner = false; }
    if (req.path.startsWith('/api/') || req.path.startsWith('/admin')) res.set('Cache-Control', 'private, no-store');
    next();
  }));

  // --- The page -----------------------------------------------------------
  async function renderHome(req, res) {
    const snapshot = services.partnerDemo ? null : await ledger();
    res.set('Cache-Control', 'no-store');
    const portal = services.partnerPortal || 'https://order.command.restaurant/promo-partners';
    const expires = new Date(Date.now() + 60 * 86400000);
    res.render('index', { snapshot, canonical: req.lang === 'en' ? 'en/' : '.', portal,
      demo: services.partnerDemo === true,
      simToday: new Date().toLocaleDateString('en-CA', { timeZone: 'America/Toronto' }),
      simExpiry: expires.toLocaleDateString('en-CA', { timeZone: 'America/Toronto' }),
      exampleExpiry: expires.toLocaleDateString(req.lang + '-CA', {
        timeZone: 'America/Toronto', day: 'numeric', month: 'short', year: 'numeric' }),
    });
  }
  router.get('/', wrap(renderHome));
  router.get('/en/', wrap(renderHome));
  router.get('/en', (req, res) => res.redirect(301, tenantPath(req, '/en/')));

  // Member access is confined to the custom domain. Command owns the
  // sign-in challenge, authorization, offers, pass data and the ledger.
  require('./lib/shop')({ router, services, tenantPath });
  router.get('/shop', (req, res) => {
    if (!services.shopOrigin && (String(req.get('Host')).toLowerCase() !== 'promodollars.ca' || tenantPath(req, '/') !== '/')) {
      return res.redirect(302, 'https://promodollars.ca/shop?lang=' + req.lang);
    }
    res.set('Referrer-Policy', 'no-referrer');
    res.set('Cache-Control', 'private, no-store');
    res.set('Content-Security-Policy', "frame-ancestors 'none'; object-src 'none'; base-uri 'self'");
    res.render('shop');
  });
  router.get('/shop/', (req, res) => res.redirect(302, tenantPath(req, '/shop?lang=' + req.lang)));

  // --- Owner console ------------------------------------------------------
  router.get('/admin', wrap(async (req, res) => {
    if (!res.locals.isOwner) return res.redirect(tenantPath(req, '/admin/login'));
    res.render('admin', { fields: Copy.FIELDS, limit: Copy.LIMIT, defaults: Copy.DEFAULTS });
  }));
  router.get('/admin/', (req, res) => res.redirect(301, tenantPath(req, '/admin')));

  router.use('/api/admin', (req, res, next) => {
    if (!res.locals.isOwner) return res.status(403).json({ error: res.locals.t.forbidden, code: 'forbidden' });
    next();
  });
  router.get('/api/admin/copy', wrap(async (req, res) => { res.json({ words: await copy.load(), defaults: Copy.DEFAULTS }); }));
  router.put('/api/admin/copy', wrap(async (req, res) => {
    const saved = await copy.save(req.body && req.body.values);
    res.json({ success: true, saved, words: await copy.load() });
  }));

  router.use((req, res) => res.status(404).render('error', { errorText: res.locals.t.not_found }));
  return router;
};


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

/** 240 → « 2,40 $ » / "$2.40". */
function money(cents, lang) {
  const v = (Math.abs(cents) / 100).toFixed(2);
  return lang === 'en' ? '$' + v : v.replace('.', ',') + ' $';
}

/** The illustrative ledger: three earns elsewhere, then the whole balance spent with you. */
function ledger(lang) {
  let balance = 0;
  return T[lang].ledger_rows.map((row) => {
    const amount = row.spend ? -balance : row.amount;
    balance += amount;
    return {
      who: row.who, spend: !!row.spend,
      entry: (amount < 0 ? '−' : '+') + money(amount, lang),
      balance: money(balance, lang),
    };
  });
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
  function renderHome(req, res) {
    res.render('index', { rows: ledger(req.lang), canonical: req.lang === 'en' ? 'en/' : '.' });
  }
  router.get('/', renderHome);
  router.get('/en/', renderHome);
  router.get('/en', (req, res) => res.redirect(301, tenantPath(req, '/en/')));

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

module.exports.money = money;
module.exports.ledger = ledger;

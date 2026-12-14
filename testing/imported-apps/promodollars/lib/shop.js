'use strict';

// Command owns the login, sessions, wallet and ledger. This tenant exchanges
// only a single-use code bound to this browser. Neither the Command login
// cookie nor an API credential is available to shop JavaScript.
module.exports = function shop({ router, services, tenantPath }) {
  // Test origins must both be explicitly injected loopback servers. Production
  // has a fixed origin and never derives its upstream from browser input.
  const local = /^http:\/\/(127\.0\.0\.1|localhost):[1-9][0-9]{0,4}$/;
  const testing = local.test(services.shopOrigin) && local.test(services.shopCommandOrigin);
  const origin = testing ? services.shopOrigin : 'https://promodollars.ca';
  const host = origin.split('://')[1];
  const command = (testing ? services.shopCommandOrigin : 'https://order.command.restaurant') + '/promo-partners';
  const prefix = testing ? 'local-' : '__Host-';
  const challengeCookie = prefix + 'pd-login';
  const sessionCookie = prefix + 'pd-shop';
  const cookie = { path: '/', httpOnly: true, secure: !testing, sameSite: 'lax' };
  const valid = value => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);
  const uuid = value => typeof value === 'string' && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value);
  const language = req => req.query.lang === 'en' ? 'en' : 'fr';
  const canonical = req => String(req.get('Host') || '').toLowerCase() === host
    && tenantPath(req, '/') === '/' && !req.isUpdatePreview && !req.isVariantPreview;
  const fail = (res, status, error) => res.status(status).json({ error });
  const protect = res => res.set({
    'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff'
  });

  router.get('/shop/login', (req, res) => {
    protect(res);
    const lang = language(req);
    if (!canonical(req)) return res.redirect(302, origin + '/shop/login?lang=' + lang);
    if (req.method !== 'GET') return res.sendStatus(204);
    const verifier = services.crypto.randomBytes(32);
    const challenge = services.crypto.sha256(verifier);
    res.cookie(challengeCookie, verifier, { ...cookie, maxAge: 22 * 60 * 1000 });
    return res.redirect(302, command + '/connect?challenge=' + challenge + '&lng=' + lang);
  });

  async function request(path, payload, bearer) {
    const headers = { Accept: 'application/json' };
    if (bearer) headers.Authorization = 'Bearer ' + bearer;
    if (payload) headers['Content-Type'] = 'application/json';
    const response = await services.fetch(command + path, {
      method: payload ? 'POST' : 'GET', headers, redirect: 'error', credentials: 'omit',
      cache: 'no-store', signal: AbortSignal.timeout(15000),
      body: payload ? JSON.stringify(payload) : undefined
    });
    if (response.status === 204) return { status: 204, data: {} };
    const data = await response.json();
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Invalid shop response');
    return { status: response.status, data };
  }

  // Reject sibling origins, even if the platform's general CORS rules allow
  // them. The shop cookies are host-only and never set on the shared mount.
  function api(fn) {
    return async (req, res) => {
      protect(res);
      const from = req.get('Origin');
      const site = req.get('Sec-Fetch-Site');
      if (!canonical(req) || req.get('X-Promo-Shop') !== '1'
        || (site && site !== 'same-origin') || (from && from !== origin)
        || (req.method === 'POST' && (from !== origin || !req.is('application/json')))) {
        return fail(res, 403, 'forbidden');
      }
      const session = req.cookies?.[sessionCookie];
      try {
        await fn(req, res, valid(session) ? session : null);
      } catch {
        if (!res.headersSent) fail(res, 503, 'unavailable');
      }
    };
  }

  function reject(res, result) {
    const code = result.data.error;
    if (result.status >= 400 && result.status < 500) {
      return fail(res, result.status, typeof code === 'string' && /^[a-z_]{1,48}$/.test(code) ? code : 'invalid_request');
    }
    return fail(res, 503, 'unavailable');
  }

  router.post('/api/shop/token', api(async (req, res) => {
    const code = req.body?.code;
    const verifier = req.cookies?.[challengeCookie];
    if (!valid(code) || !valid(verifier)) return fail(res, 400, 'invalid_code');
    const result = await request('/token', { code, verifier });
    if (result.status !== 200 || !valid(result.data.token)) return reject(res, result);
    res.clearCookie(challengeCookie, cookie);
    res.cookie(sessionCookie, result.data.token, { ...cookie, maxAge: 12 * 60 * 60 * 1000 });
    return res.json({ ok: true });
  }));

  router.post('/api/shop/logout', api(async (req, res, session) => {
    res.clearCookie(challengeCookie, cookie);
    res.clearCookie(sessionCookie, cookie);
    if (session) {
      const result = await request('/disconnect', {}, session);
      if (![200, 204, 401].includes(result.status)) return reject(res, result);
    }
    return res.json({ ok: true });
  }));

  function shopAction(action) {
    return api(async (req, res, session) => {
      if (!session && action !== 'catalog') return fail(res, 401, 'account_required');
      const { offerId, requestId, passId, provider } = req.body || {};
      let payload;
      if (action === 'exchange') {
        if (!uuid(offerId) || !uuid(requestId)) return fail(res, 400, 'invalid_request');
        payload = { offerId, requestId };
      } else if (action === 'pass') {
        if (!uuid(passId) || !['qr', 'apple', 'google'].includes(provider)) return fail(res, 400, 'invalid_request');
        payload = { passId, provider };
      }
      const endpoint = '/shop/' + action + '?lng=' + language(req);
      let result = await request(endpoint, payload, session);
      if (session && result.status === 401) {
        res.clearCookie(sessionCookie, cookie);
        if (action === 'catalog') result = await request(endpoint);
      }
      if (result.status !== 200 || 'token' in result.data) return reject(res, result);
      return res.json(result.data);
    });
  }
  router.get('/api/shop/catalog', shopAction('catalog'));
  router.post('/api/shop/exchange', shopAction('exchange'));
  router.post('/api/shop/pass', shopAction('pass'));
};

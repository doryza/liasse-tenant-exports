'use strict';

// Only the net program amount and Command's own snapshot time are public.
// Never proxy headers, cookies, query parameters or member credentials.
module.exports = function ledger(services) {
  const url = 'https://order.command.restaurant/promo-partners/ledger-total';
  let reading, refreshAt = 0;
  async function fetchTotal() {
    try {
      const response = await services.fetch(url, {
        method: 'GET', headers: { Accept: 'application/json' }, credentials: 'omit',
        redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(1800)
      });
      if (response.status !== 200) return null;
      const { totalCents, asOf } = await response.json();
      const time = Date.parse(asOf);
      if (!Number.isSafeInteger(totalCents) || !Number.isFinite(time)
        || Math.abs(Date.now() - time) > 12000) return null;
      return { totalCents, asOf: new Date(time).toISOString() };
    } catch {
      return null;
    }
  }
  return function snapshot() {
    if (!reading || Date.now() >= refreshAt) {
      refreshAt = Infinity;
      reading = fetchTotal().finally(() => { refreshAt = Date.now() + 1000; });
    }
    return reading;
  };
};

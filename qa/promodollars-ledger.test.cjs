'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const ledger = require('../testing/imported-apps/promodollars/lib/ledger');

test('only the net amount and snapshot date reach the homepage, with no credentials', async () => {
  let calls = 0;
  const asOf = new Date().toISOString();
  const snapshot = ledger({ fetch: async (url, options) => {
    calls++;
    assert.equal(url, 'https://order.command.restaurant/promo-partners/ledger-total');
    assert.equal(options.credentials, 'omit');
    assert.equal(options.redirect, 'error');
    assert.deepEqual(options.headers, { Accept: 'application/json' });
    assert.equal(options.method, 'GET');
    return { status: 200, json: async () => ({ totalCents: 3045001, asOf, privateField: 'ignore' }) };
  } });
  const values = await Promise.all([snapshot(), snapshot(), snapshot()]);
  assert.equal(calls, 1);
  for (const item of values) assert.deepEqual(item, { totalCents: 3045001, asOf });
});

test('invalid, stale and failed totals never become fake zeroes', async () => {
  const asOf = new Date().toISOString();
  for (const item of [
    { totalCents: 3500, asOf: new Date(Date.now() - 60000).toISOString() },
    { totalCents: 3500, asOf: 'unknown' },
    { totalCents: '42', asOf },
    { totalCents: 1.22, asOf },
    { totalCents: Number.MAX_SAFE_INTEGER + 1, asOf },
    null
  ]) {
    const read = ledger({ fetch: async () => ({ status: 200, json: async () => item }) });
    assert.equal(await read(), null);
  }
  assert.equal(await ledger({ fetch: async () => { throw Error('offline'); } })(), null);
  assert.equal(await ledger({ fetch: async () => ({ status: 503 }) })(), null);
  const zero = ledger({ fetch: async () => ({ status: 200, json: async () => ({ totalCents: 0, asOf }) }) });
  assert.deepEqual(await zero(), { totalCents: 0, asOf });
});

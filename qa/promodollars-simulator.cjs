// Run with Playwright against the Command partner preview on port 4782.
// --live limits checks on the public hosts to reads and draft navigation.
// The local demo uses its fixture login. Neither mode submits a campaign.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const live = process.argv.includes('--live');
const root = live ? 'https://promodollars.ca' : 'http://127.0.0.1:4782';

(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  const results = await Promise.allSettled(
    [
      [320, 'fr'],
      [390, 'fr'],
      [850, 'en'],
      [1420, 'en'],
      [1280, 'fr'],
    ].map(async ([w, lng]) => {
      const p = await b.newPage({ viewport: { width: w, height: 1050 }, locale: lng + '-CA' });
      const failures = [];
      p.on('pageerror', (e) => failures.push(e.message));
      p.setDefaultTimeout(8000);
      let published = false;
      p.on('request', (r) => {
        if (r.url().includes('/api/publish')) published = true;
      });
      const check = async (id, num) => {
        const txt = await p.innerText('#' + id);
        const parsed = Number(txt.replace(/[^0-9.,]/g, '').replace(/,/g, lng === 'fr' ? '.' : ''));
        assert.equal(parsed, num, id + ' ' + txt + ' expected ' + num);
      };
      const checkWidth = async () => {
        assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'overflow ' + w);
      };
      try {
        await p.goto(root + (lng === 'en' ? '/en/' : '/') + '#calculator', { waitUntil: 'domcontentloaded' });
        await p.waitForSelector('#sim-cap');
        await p.evaluate(() => document.fonts.ready);
        await check('sim-cost', 50);
        await check('left', 25);
        await check('sim-budget', 5000);
        await p.click('.peak-rate span');
        await check('discount', 50);
        await check('due', 50);
        await p.click('#sim-reset');
        await check('discount', 25);
        await p.click('#sim-add');
        await check('discount', 50);
        await check('due', 150);
        await check('left', 0);
        assert(await p.isDisabled('#sim-add'));
        await checkWidth();
        await p.fill('#bill', '99.99');
        await check('discount', 25);
        await check('due', 174.99);
        await check('left', 25);
        await p.click('.sim-visit button');
        await check('discount', 0);
        await check('due', 99.99);
        await p.click('[data-credit="10"]');
        await check('sim-cost', 10);
        await check('sim-budget', 250);
        await check('discount', 10);
        await check('due', 10);
        await checkWidth();
        await p.click('[data-credit="100"]');
        await check('sim-budget', 2000);
        await check('due', 400);
        await check('discount', 100);
        await p.fill('#sim-cap', '0.01');
        await p.fill('#sim-minimum', '0');
        await p.fill('#bill', '0.01');
        await p.click('.peak-rate span');
        await check('discount', 0.01);
        await check('left', 0);
        await check('due', 0);
        await p.fill('#sim-cap', '100.01');
        assert(!(await p.locator('#sim-open').getAttribute('href')));
        assert.equal(await p.innerText('#due'), '—');
        await p.fill('#sim-cap', '12.34');
        await p.fill('#sim-count', '7');
        await p.fill('#bill', '9.99');
        await check('discount', 5);
        await check('left', 7.34);
        await check('sim-budget', 86.38);
        await p.fill('#sim-expiry', '2000-01-01');
        assert(!(await p.locator('#sim-open').getAttribute('href')));
        await p.fill('#sim-expiry', '2099-01-20');
        assert.match(
          await p.locator('#sim-open').getAttribute('href'),
          /offer=1234-0-50-7-2099-01-20#create/,
        );
        await p.click('#sim-open');
        await p.waitForSelector('#auth');
        assert.equal(await p.locator('#simulator-note').count(), 1);
        if (!live) {
          await p.click('#try');
          await p.waitForSelector('#simulator-note');
        }
        for (const [key, value] of Object.entries({
          cap: '12.34',
          minimum: '0',
          quantity: '7',
          expiresOn: '2099-01-20',
        })) {
          assert.equal(await p.inputValue('#design [name=' + key + ']'), value);
        }
        assert.equal(await p.locator('#design :checked').inputValue(), '50');
        assert.equal(published, false);
        assert.deepEqual(failures, []);
        console.log(
          'PASS',
          lng,
          w,
          'multi-visit cap, minimum, three presets, penny rounding, draft, no publish',
        );
      } catch (e) {
        console.log(
          'Error',
          w,
          e.message.slice(0, 180),
          failures,
          (await p.locator('body').innerText()).slice(0, 160),
        );
        throw e;
      } finally {
        await p.close();
      }
    }),
  );
  if (results.some((r) => r.status === 'rejected')) process.exitCode = 1;
  await b.close();
})();

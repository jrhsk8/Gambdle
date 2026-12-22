// Plays the real game in Chromium with a fake clock, to check what happens when a tab stays open past
// midnight or past a new release. Every outside request is faked, so nothing reaches the real server.
// Runs in `npm test`. On its own: node tests/harness/day-rollover.js

const http = require('http');
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html' };

// 23:58 in Arizona on Dec 21, 2026.
const LATE = '2026-12-22T06:58:00Z';

async function run(browser) {
  let version = fs.readFileSync(path.join(ROOT, 'version.txt'), 'utf8');
  const current = version;
  const server = http.createServer((req, res) => {
    const url = req.url.split('?')[0];
    if (url === '/version.txt') { res.writeHead(200); return res.end(version); }
    const file = path.join(ROOT, url === '/' ? 'index.html' : decodeURIComponent(url));
    if (!fs.existsSync(file)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  await new Promise(r => server.listen(0, r));
  const base = `http://localhost:${server.address().port}/`;
  const results = [];

  // Opens the game at `time` and gives the test helpers for looking at it.
  async function scenario(name, time, fn, { fontDelay = 0 } = {}) {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
    const page = await ctx.newPage();
    const t = { page, loads: 0, scores: [], submitStatus: 200 };
    page.on('load', () => t.loads++);
    await page.route('**/*', async r => {
      const url = r.request().url();
      if (url.startsWith(base)) return r.continue();
      if (url.includes('fonts.googleapis')) return r.fulfill({ contentType: 'text/css', body: "@font-face{font-family:VT323;src:url(https://fonts.gstatic.com/v.woff2)}" });
      if (url.includes('fonts.gstatic')) {
        await new Promise(d => setTimeout(d, fontDelay));
        return r.fulfill({ contentType: 'font/woff2', headers: { 'access-control-allow-origin': '*' }, body: fs.readFileSync(path.join(ROOT, 'assets/vt323-latin.woff2')) }).catch(() => {});
      }
      if (url.includes('submit-score')) {
        t.scores.push(JSON.parse(r.request().postData()));
        return r.fulfill({ status: t.submitStatus, contentType: 'application/json', body: '{}' });
      }
      return r.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
    });
    await page.clock.install({ time: new Date(time) });
    await page.goto(base);
    t.comeBack = async () => { await page.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); }); await page.waitForTimeout(400); };
    t.look = () => page.evaluate(() => ({ screen: S.screen, day: S.day, seed: getDailySeed(), chips: S.chips, history: JSON.parse(localStorage.gambdle_history || '{}'),
      ownCards: JSON.stringify(DEAL.bjShoe) === JSON.stringify(buildDeal(getRngSeed()).bjShoe) }));
    t.startRun = () => page.evaluate(() => { startGame(); mutate(s => { s.bjHistory = [{ slot: 'bj', delta: 500, result: 'win' }]; s.bjHand = 3; s.chips = 1500; }); });
    t.finishRun = async () => { await page.evaluate(() => { mutate(s => { s.rResult = { slot: 'r', delta: 0, result: 'push' }; }); advanceTo('results'); }); await page.waitForTimeout(200); };
    const fails = [];
    t.is = (got, want, what) => { if (JSON.stringify(got) !== JSON.stringify(want)) fails.push(`${what}: wanted ${JSON.stringify(want)}, got ${JSON.stringify(got)}`); };
    try { await fn(t); } catch (e) { fails.push(e.message.split('\n')[0]); }
    results.push({ name, fails });
    await ctx.close();
  }

  await scenario('a run that crosses midnight counts for the day it started', LATE, async t => {
    await t.startRun();
    await t.page.clock.fastForward('05:00');
    await t.comeBack();
    t.is((await t.look()).screen, 'bj', 'run not interrupted');
    await t.finishRun();
    t.is(t.scores.map(s => [s.seed, s.chips]), [[20261221, 1500]], 'submitted for');
    t.is((await t.look()).history, { 20261221: 1500 }, 'history');
    await t.comeBack();
    const now = await t.look();
    t.is([now.screen, now.day, now.chips, now.ownCards], ['intro', 232, 1000, true], 'then a fresh new day');
    t.is(now.history, { 20261221: 1500 }, 'history kept');
  });
  await scenario('Start on a tab left open overnight loads the new day', '2026-12-22T02:00:00Z', async t => {
    await t.page.clock.fastForward('14:00:00');
    await t.page.click('.intro-start');
    await t.page.waitForTimeout(400);
    const now = await t.look();
    t.is([now.screen, now.seed, now.ownCards, t.loads], ['intro', 20261222, true, 2], 'page');
  });
  await scenario('a run left for two days is dropped', LATE, async t => {
    await t.startRun();
    await t.page.clock.fastForward('26:00:00');
    await t.comeBack();
    const now = await t.look();
    t.is([now.screen, now.seed, t.scores.length], ['intro', 20261223, 0], 'page');
  });
  await scenario('a score that failed to send is sent before the new day loads', LATE, async t => {
    t.submitStatus = 500;
    await t.startRun(); await t.finishRun();
    await t.page.clock.fastForward('05:00');
    await t.comeBack();
    t.is((await t.look()).seed, 20261221, 'waits while it still fails');
    t.submitStatus = 200;
    await t.comeBack();
    t.is(t.scores.every(s => s.seed === 20261221), true, 'always sent for its own day');
    t.is((await t.look()).seed, 20261222, 'then moves on');
  });
  await scenario('a loan on New Year\'s Eve comes off on Jan 1', '2027-01-01T06:58:00Z', async t => {
    await t.page.clock.fastForward('05:00');
    t.is(await t.page.evaluate(() => { borrowChips(); return JSON.parse(localStorage.gambdle_borrow_debt).targetSeed; }), 20270101, 'due');
  });
  version = 'v9.99\n';
  await scenario('a new version reloads once, not in a loop', LATE, async t => {
    await t.page.waitForTimeout(600);
    t.is(t.loads, 2, 'page loads');
    await t.comeBack();
    t.is(t.loads, 2, 'page loads after coming back');
  });
  version = current;
  await scenario('no reload when up to date', LATE, async t => { await t.page.waitForTimeout(400); t.is(t.loads, 1, 'page loads'); });
  await scenario('banner text is full size even if the font is slow', LATE, async t => {
    const size = () => t.page.evaluate(() => ['.mod-banner-r', '.mod-banner-title'].map(s => getComputedStyle(document.querySelector(s)).fontSize));
    await t.page.waitForTimeout(900);
    const first = await size();
    await t.page.evaluate(() => render());
    t.is(first, await size(), 'same as a redraw with the font loaded');
  }, { fontDelay: 400 });

  server.close();
  return results;
}

module.exports = { run };

if (require.main === module) {
  (async () => {
    const browser = await require('playwright').chromium.launch();
    const results = await run(browser);
    await browser.close();
    for (const r of results) console.log(`${r.fails.length ? '❌' : '✅'} ${r.name}${r.fails.map(f => `\n     ${f}`).join('')}`);
    process.exit(results.some(r => r.fails.length) ? 1 : 0);
  })();
}

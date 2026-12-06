// BR end + streak test (6 Dec 2026): the clock running out with many alive must NOT crown a winner, and an 8-kill streak in BR
// must not call a map-wide airstrike (it wiped every player and called a win).
// Run (static server on :8765 as for run.cjs):  cd tests && node br_win.cjs
const { chromium } = require('playwright-core');
const { spawn } = require('child_process');
const path = require('path');
const BASE = process.env.SZ_URL || 'http://localhost:8765/index.html';
const PORT = 8798, MP = `ws://localhost:${PORT}`;
const results = [];
const check = (name, ok, info = '') => { results.push({ name, ok }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info ? '  [' + info + ']' : ''}`); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = (pg, fn, arg, ms = 30000) => pg.waitForFunction(fn, arg, { timeout: ms, polling: 250 }).then(() => true, () => false);
(async () => {
  const srv = spawn(process.execPath, [path.join(__dirname, '..', 'server', 'server.mjs')], { env: { ...process.env, PORT: String(PORT), BR_SIZE: '12', BR_DROP: '10', ROUND_TIME: '75', BOT_HITS: '0', END_PAUSE: '30' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = ''; srv.stdout.on('data', d => { log += d; }); srv.stderr.on('data', d => { log += d; });
  await sleep(600);
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/chromium', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  try {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    await ctx.addInitScript(() => {
      if (sessionStorage.getItem('seeded')) return; sessionStorage.setItem('seeded', '1');
      localStorage.clear(); localStorage.setItem('sz_onboard_done', '1'); localStorage.setItem('sz_tutorial_done', '1'); localStorage.setItem('sz_name', JSON.stringify('Alpha'));
      localStorage.setItem('sz_login', JSON.stringify({ last: new Date().toISOString().slice(0, 10), day: 1 }));
      localStorage.setItem('sz_settings', JSON.stringify({ quality: 'low', qMigrated: 1 }));
    });
    const pg = await ctx.newPage(); const errors = [];
    pg.on('pageerror', e => errors.push(String(e)));
    await pg.goto(`${BASE}?test=1&mp=${encodeURIComponent(MP)}`);
    await pg.waitForFunction(() => window.__game?.ready && document.getElementById('lobby').classList.contains('show'), null, { timeout: 90000 });
    await pg.evaluate(() => __game.netStart('obr'));
    let ok = await until(pg, () => __game.net.ready && __game.state.running && __game.br.on, null, 90000);
    check('drops into BR with bots', ok);
    ok = await until(pg, () => __game.br.alive > 0 && __game.br.zone, null, 30000); await sleep(15000);   // past the drop window
    const k0 = await pg.evaluate(() => __game.state.stats.kills);
    const st = await pg.evaluate(() => __game.dmStreak(8)); await sleep(3500);
    const s1 = await pg.evaluate(() => ({ kills: __game.state.stats.kills, alive: __game.br.alive, end: document.getElementById('end').classList.contains('show') }));
    check('8 streak in BR: no airstrike, nobody dies, no win', st === 8 && s1.kills === k0 && !s1.end && s1.alive > 2, JSON.stringify({ st, k0, ...s1 }));
    ok = await until(pg, () => document.getElementById('end').classList.contains('show'), null, 90000);
    const e = ok ? await pg.evaluate(() => ({ badge: document.getElementById('rankBadge').textContent, place: __game.br.place, alive: __game.br.alive })) : null;
    check('clock runs out with many alive: no LAST ONE STANDING, TIME UP placement', ok && !/LAST ONE STANDING/.test(e.badge) && /TIME UP · #\d+ OF 12/.test(e.badge), JSON.stringify(e));
    check('no page errors', !errors.length, errors.slice(0, 3).join(' | '));
  } catch (err) { check('test ran', false, String(err)); }
  await browser.close(); srv.kill();
  const f = results.filter(r => !r.ok).length; console.log(`\n${results.length - f}/${results.length} passed`); process.exit(f ? 1 : 0);
})();

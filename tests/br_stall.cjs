// BR connection test: a frozen frame loop (hidden tab, covered window, long hitch) must not get the player timed out,
// and a dropped connection rejoins a match instead of throwing the player back to the menu.
// Run (static server on :8765 as for run.cjs):  cd tests && node br_stall.cjs
const { chromium } = require('playwright-core');
const { spawn } = require('child_process');
const path = require('path');
const BASE = process.env.SZ_URL || 'http://localhost:8765/index.html';
const PORT = 8798, MP = `ws://localhost:${PORT}`;
const results = [];
const check = (name, ok, info = '') => { results.push({ name, ok }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info ? '  [' + info + ']' : ''}`); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = (pg, fn, arg, ms = 30000) => pg.waitForFunction(fn, arg, { timeout: ms, polling: 200 }).then(() => true, () => false);
(async () => {
  const srv = spawn(process.execPath, [path.join(__dirname, '..', 'server', 'server.mjs')], { env: { ...process.env, PORT: String(PORT), BR_SIZE: '12' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = ''; srv.stdout.on('data', d => { log += d; }); srv.stderr.on('data', d => { log += d; });
  await sleep(600);
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/chromium', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  try {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    await ctx.addInitScript(() => {
      if (sessionStorage.getItem('seeded')) return; sessionStorage.setItem('seeded', '1');
      localStorage.clear(); localStorage.setItem('sz_onboard_done', '1'); localStorage.setItem('sz_tutorial_done', '1'); localStorage.setItem('sz_name', '"Alpha"');
      localStorage.setItem('sz_login', JSON.stringify({ last: new Date().toISOString().slice(0, 10), day: 1 }));
      localStorage.setItem('sz_settings', JSON.stringify({ quality: 'low', qMigrated: 1 }));
    });
    const pg = await ctx.newPage(); const errs = [];
    pg.on('pageerror', e => errs.push(String(e))); pg.on('console', m => { if (m.type() === 'error' && !/AudioContext|WebSocket|GL Driver/.test(m.text())) errs.push(m.text()); });
    await pg.goto(`${BASE}?test=1&mp=${encodeURIComponent(MP)}`);
    await pg.waitForFunction(() => window.__game?.ready && document.getElementById('lobby').classList.contains('show'), null, { timeout: 90000 });
    await pg.evaluate(() => __game.netStart('obr'));
    let ok = await until(pg, () => __game.NET.ready && __game.br.on, null, 90000);
    const room = await pg.evaluate(() => __game.NET.room);
    // freeze the frame loop for 40 s (what a hidden tab or a covered window does), then let it run again
    await pg.evaluate(() => { window.__raf = window.requestAnimationFrame; window.requestAnimationFrame = cb => { window.__held = cb; return 0; }; });
    await sleep(40000);
    await pg.evaluate(() => { window.requestAnimationFrame = window.__raf; window.__raf(window.__held); });
    await sleep(1500);
    const s = await pg.evaluate(() => ({ on: __game.NET.on, room: __game.NET.room, lobby: document.getElementById('lobby').classList.contains('show') }));
    check('a 40 s frozen frame loop does not get the player timed out', ok && s.on && s.room === room && !s.lobby && !/timeout/.test(log), JSON.stringify(s));
    // the connection drops: the player rejoins a BR, not the menu
    await pg.evaluate(() => __game.NET.ws.close());
    ok = await until(pg, () => __game.NET.ready && __game.br.on && __game.state.running, null, 30000);
    const r = await pg.evaluate(() => ({ on: __game.NET.on, room: __game.NET.room, lobby: document.getElementById('lobby').classList.contains('show'), ann: document.getElementById('announce')?.textContent }));
    check('a dropped connection rejoins a battle royale (not the menu)', ok && r.on && !r.lobby, JSON.stringify(r));
    check('no page errors', !errs.length, errs.slice(0, 3).join(' | '));
    await ctx.close();
  } catch (e) { check('test run', false, String(e).slice(0, 300)); }
  await browser.close(); srv.kill();
  console.log('--- server log ---\n' + log.split('\n').slice(-8).join('\n'));
  const f = results.filter(r => !r.ok).length; console.log(`\n${results.length - f}/${results.length} passed`); process.exit(f ? 1 : 0);
})();

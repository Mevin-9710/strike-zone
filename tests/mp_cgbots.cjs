// CrazyGames bots build (9 Dec): PLAY joins the online server room at once (no "finding players" wait) and the room is
// bot-filled with the same Enemy AI the web build uses. A second player lands in the same room; server down = offline bots.
// Run (static server on :8765 as for run.cjs):  cd tests && node mp_cgbots.cjs
const { chromium } = require('playwright-core');
const { spawn } = require('child_process');
const path = require('path');
const BASE = process.env.SZ_URL || 'http://localhost:8765/index.html';
const PORT = 8792, MP = `ws://localhost:${PORT}`;
const results = [];
const check = (name, ok, info = '') => { results.push({ name, ok }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info ? '  [' + info + ']' : ''}`); };
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function client(browser, { phone = false, name, mp = MP } = {}) {
  const ctx = await browser.newContext(phone ? { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 } : { viewport: { width: 1280, height: 720 } });
  await ctx.addInitScript(n => {
    if (sessionStorage.getItem('seeded')) return; sessionStorage.setItem('seeded', '1');
    localStorage.clear(); localStorage.setItem('sz_onboard_done', '1'); localStorage.setItem('sz_tutorial_done', '1'); localStorage.setItem('sz_name', JSON.stringify(n));
    localStorage.setItem('sz_login', JSON.stringify({ last: new Date().toISOString().slice(0, 10), day: 1 }));
    localStorage.setItem('sz_settings', JSON.stringify({ quality: 'low', qMigrated: 1 }));
  }, name);
  const pg = await ctx.newPage(); pg.errors = [];
  pg.on('pageerror', e => pg.errors.push(String(e))); pg.on('console', m => { if (m.type() === 'error' && !/AudioContext|WebSocket|ERR_CONNECTION_REFUSED|Failed to load resource/.test(m.text())) pg.errors.push(m.text()); });
  await pg.goto(`${BASE}?test=1&quickbots=1&mp=${encodeURIComponent(mp)}${phone ? '&touch=1' : ''}`);
  await pg.waitForFunction(() => window.__game?.ready && document.getElementById('lobby').classList.contains('show'), null, { timeout: 90000 });
  return { ctx, pg };
}
const until = (pg, fn, arg, ms = 30000) => pg.waitForFunction(fn, arg, { timeout: ms, polling: 200 }).then(() => true, () => false);
const net = pg => pg.evaluate(() => __game.net);

(async () => {
  const srv = spawn(process.execPath, [path.join(__dirname, '..', 'server', 'server.mjs')], { env: { ...process.env, PORT: String(PORT), ROUND_TIME: '90', END_PAUSE: '4' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = ''; srv.stdout.on('data', d => { log += d; }); srv.stderr.on('data', d => { log += d; });
  await sleep(600);
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/chromium', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
  try {
    // 1. PLAY: no waiting screen, the bot-filled room starts the round
    const A = await client(browser, { name: 'Alpha' });
    await A.pg.evaluate(() => __game.play('tdm'));
    let ok = await until(A.pg, () => __game.net.on && __game.net.ready && __game.state.running, null, 40000);
    let a = await net(A.pg);
    const warmA = await A.pg.evaluate(() => !!document.getElementById('warmBox') || document.body.classList.contains('warm'));
    check('PLAY joins the bot-filled room at once (no finding-players wait)', ok && a.room && a.ents > 1 && a.aiBots > 0, JSON.stringify({ room: a.room, ents: a.ents, bots: a.aiBots }));
    check('the match starts in the online room (not offline, no warm-up range)', ok && a.on && !warmA, '');
    check('the room has the full 4v4 (you + bots)', a.ents === 8 && a.aiBots >= 6, JSON.stringify({ ents: a.ents, bots: a.aiBots }));

    // 2. a second player joins quick play: same room, bots make way
    const B = await client(browser, { phone: true, name: 'Bravo' });
    await B.pg.evaluate(() => __game.play('tdm'));
    ok = await until(B.pg, () => __game.net.on && __game.net.ready && __game.state.running, null, 40000);
    const b = await net(B.pg);
    check('2nd player joins the same mode room and plays', ok && b.room === a.room, JSON.stringify({ a: a.room, b: b.room, mode: b.mode }));
    await until(A.pg, () => __game.net.aiBots === 6, null, 10000);   // the host drops one bot for the human
    const a2 = await net(A.pg);
    check('1 human + 7 bots -> 2 humans + 6 bots', b.ents === 8 && a2.aiBots === 6, JSON.stringify({ before: a.aiBots, after: a2.aiBots, ents: b.ents }));

    // 3. server down: same bots offline
    const D = await client(browser, { name: 'Delta', mp: 'ws://127.0.0.1:1' });
    await D.pg.evaluate(() => __game.play('tdm'));
    ok = await until(D.pg, () => __game.state.running && !__game.net.on && __game.state.enemies.length > 0, null, 120000);   // netWake waits 60 s for the dead server
    check('server unreachable: offline bots match starts', ok, JSON.stringify(await D.pg.evaluate(() => ({ enemies: __game.state.enemies.length, net: __game.net.on }))));
    await D.ctx.close();

    // 4. battle royale is bot-filled too
    const E = await client(browser, { name: 'Echo' });
    await E.pg.evaluate(() => __game.play('br'));
    ok = await until(E.pg, () => __game.net.on && __game.net.ready && __game.br.on && __game.net.ents > 1, null, 150000);   // SwiftShader island load can outlast the 40 s drop window
    const e = await net(E.pg);
    check('BR: enters the island room with bots', ok && e.mode === 'br' && e.ents > 1, JSON.stringify({ mode: e.mode, ents: e.ents }));
    check('no page errors', !A.pg.errors.length && !B.pg.errors.length && !E.pg.errors.length, A.pg.errors.concat(B.pg.errors, E.pg.errors).slice(0, 3).join(' | '));
    await A.ctx.close(); await B.ctx.close(); await E.ctx.close();
  } catch (e) { check('test ran', false, String(e && e.stack || e)); }
  await browser.close(); srv.kill();
  const f = results.filter(r => !r.ok).length;
  console.log(`\n${results.length - f}/${results.length} passed`); if (f) { console.log(log.split('\n').slice(-25).join('\n')); }
  process.exit(f ? 1 : 0);
})();


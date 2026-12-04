// No-bots online build (CrazyGames): warm-up range while the server waits, rounds start at 2 real players, back to the
// warm-up when one leaves, invites join a room by id, server down = warm-up + retry. No bots anywhere.
// Run (static server on :8765 as for run.cjs):  cd tests && node mp_nobots.cjs
const { chromium } = require('playwright-core');
const { spawn } = require('child_process');
const path = require('path');
const BASE = process.env.SZ_URL || 'http://localhost:8765/index.html';
const PORT = 8791, MP = `ws://localhost:${PORT}`;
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
  await pg.goto(`${BASE}?test=1&nobots=1&mp=${encodeURIComponent(mp)}${phone ? '&touch=1' : ''}`);
  await pg.waitForFunction(() => window.__game?.ready && document.getElementById('lobby').classList.contains('show'), null, { timeout: 90000 });
  return { ctx, pg };
}
const warm = pg => pg.evaluate(() => __game.warm);
const until = (pg, fn, arg, ms = 30000) => pg.waitForFunction(fn, arg, { timeout: ms, polling: 200 }).then(() => true, () => false);
const bots = pg => pg.evaluate(() => { const n = __game.net; return { ents: n.ents, aiBots: n.aiBots, enemies: __game.state.enemies.length }; });

(async () => {
  const srv = spawn(process.execPath, [path.join(__dirname, '..', 'server', 'server.mjs')], { env: { ...process.env, PORT: String(PORT), ROUND_TIME: '60', END_PAUSE: '4' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = ''; srv.stdout.on('data', d => { log += d; }); srv.stderr.on('data', d => { log += d; });
  await sleep(600);
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/chromium', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
  try {
    // 1. alone: PLAY puts you on the warm-up range at once, in a joinable no-bots room
    const A = await client(browser, { name: 'Alpha' });
    await A.pg.evaluate(() => __game.netNb('tdm'));
    let ok = await until(A.pg, () => __game.warm.on && __game.warm.status === 'wait' && __game.state.running && __game.warm.targets > 0);
    let a = await warm(A.pg);
    check('alone: warm-up runs on a real arena, waiting 1/2, room joinable', ok && a.n === 1 && a.need === 2 && a.wait && !a.netOn && a.joinable && a.room, JSON.stringify(a));
    check('warm-up has the gun range + pop-ups (>= 8 targets), no bots', a.targets >= 8 && (await bots(A.pg)).enemies === 0, JSON.stringify({ t: a.targets, ...(await bots(A.pg)) }));
    check('warm-up status card shows WAITING FOR PLAYERS', await A.pg.evaluate(() => /WAITING FOR PLAYERS · 1\/2/.test(document.getElementById('warmBox')?.textContent || '') && getComputedStyle(document.getElementById('sStrip')).display === 'none'));
    // shoot the nearest target
    const hit = await A.pg.evaluate(async () => { const g = __game; for (let i = 0; i < 6; i++) { g.warmShoot(0); g.step(0.05); g.fire(); g.step(0.05); if (g.warm.hits) break; } return g.warm.hits; });
    check('a shot knocks a target down (counts a hit)', hit >= 1, String(hit));
    const g0 = await warm(A.pg); await A.pg.keyboard.press('g'); await A.pg.evaluate(() => __game.step(0.1)); const g1 = await warm(A.pg);
    check('G cycles to the next gun in the warm-up', g0.gun !== g1.gun, `${g0.gun} -> ${g1.gun}`);

    // 2. a second player who picked another mode is put into the busy room (quick play), the round starts for both
    const B = await client(browser, { phone: true, name: 'Bravo' });
    await B.pg.evaluate(() => __game.netNb('br'));
    ok = await until(A.pg, () => !__game.warm.on && __game.net.ready && __game.state.running, null, 40000) && await until(B.pg, () => !__game.warm.on && __game.net.ready && __game.state.running, null, 40000);
    const na = await A.pg.evaluate(() => __game.net), nb = await B.pg.evaluate(() => __game.net);
    check('2nd player (other mode picked) joins the busy room; both drop into the match', ok && na.room === nb.room && nb.mode === 'tdm' && na.team !== nb.team, JSON.stringify({ a: [na.room, na.mode, na.team], b: [nb.room, nb.mode, nb.team] }));
    check('the online match has no bots (2 humans only)', na.ents === 2 && nb.ents === 2 && !na.aiBots, JSON.stringify({ a: na.ents, b: nb.ents, ai: na.aiBots }));
    check('warm-up card and targets are gone in the match', await A.pg.evaluate(() => !document.getElementById('warmBox') && !document.body.classList.contains('warm')));

    // 3. an invite: a 3rd player joins this exact room by id
    const C = await client(browser, { name: 'Charlie' });
    await C.pg.evaluate(r => __game.netNb('ffa', { room: r, mode: 'tdm' }), na.room);
    ok = await until(C.pg, () => __game.net.ready && __game.state.running, null, 40000);
    const nc = await C.pg.evaluate(() => __game.net);
    check('invite: joins the friend\'s room by id, mid-round', ok && nc.room === na.room, JSON.stringify([nc.room, na.room]));
    await C.ctx.close();

    // 4. the other player leaves: back to the warm-up, waiting again
    await B.ctx.close();
    ok = await until(A.pg, () => __game.warm.on && __game.warm.status === 'wait' && __game.state.running, null, 20000);
    a = await warm(A.pg);
    check('alone again: back to the warm-up (no bots fill in)', ok && a.n === 1 && a.room === na.room, JSON.stringify(a));

    // 5. server unreachable: warm-up anyway, says it is retrying
    const D = await client(browser, { name: 'Delta', mp: 'ws://localhost:1' });
    await D.pg.evaluate(() => __game.netNb('tdm'));
    ok = await until(D.pg, () => __game.warm.on && __game.warm.status === 'down' && __game.state.running, null, 30000);
    check('server down: warm-up still plays and says it is retrying', ok && /RETRYING/.test(await D.pg.evaluate(() => document.getElementById('warmBox')?.textContent || '')));
    await D.ctx.close();

    // 6. back to the lobby leaves the room and clears the warm-up
    await A.pg.evaluate(() => __game.openLobby());
    await sleep(500);
    a = await warm(A.pg);
    check('lobby: warm-up off, room left', !a.on && !a.wait && !a.netOn && !(await A.pg.evaluate(() => document.getElementById('warmBox'))), JSON.stringify(a));
    check('no page errors', !A.pg.errors.length, A.pg.errors.slice(0, 3).join(' | '));
    await A.ctx.close();

    // 7. battle royale: two players, no bots on the island, the drop starts when the 2nd is in
    const E = await client(browser, { name: 'Echo' }), F = await client(browser, { phone: true, name: 'Fox' });
    await E.pg.evaluate(() => __game.netNb('br'));
    await until(E.pg, () => __game.warm.on && __game.warm.status === 'wait', null, 30000);
    await F.pg.evaluate(() => __game.netNb('br'));
    ok = await until(E.pg, () => __game.net.ready && __game.br.on, null, 120000) && await until(F.pg, () => __game.net.ready && __game.br.on, null, 120000);
    const ne = await E.pg.evaluate(() => __game.net), nf = await F.pg.evaluate(() => __game.net);
    check('BR: 2 players, same island, no bots', ok && ne.mode === 'br' && ne.room === nf.room && ne.ents === 2, JSON.stringify({ e: [ne.mode, ne.room, ne.ents], f: [nf.mode, nf.room, nf.ents] }));
    check('no page errors (BR)', !E.pg.errors.length && !F.pg.errors.length, E.pg.errors.concat(F.pg.errors).slice(0, 3).join(' | '));
    await E.ctx.close(); await F.ctx.close();
  } catch (e) { check('test ran', false, String(e && e.stack || e)); }
  await browser.close(); srv.kill();
  const f = results.filter(r => !r.ok).length;
  console.log(`\n${results.length - f}/${results.length} passed`); if (f) { console.log(log.split('\n').slice(-25).join('\n')); }
  process.exit(f ? 1 : 0);
})();

// Battle royale drop test: a local server + two real clients (desktop host + phone). Both ride the same drop ship,
// the desktop jumps (SPACE), skydives, opens the glider and lands; the phone sees it in the air, then rides to the
// auto-jump. Host bots ride the ship too, jump near their landing spots and land spread out.
// Run (static server on :8765 as for run.cjs):  cd tests && node br_drop.cjs     (SHOTS=dir saves screenshots)
const { chromium } = require('playwright-core');
const { spawn } = require('child_process');
const path = require('path');
const BASE = process.env.SZ_URL || 'http://localhost:8765/index.html';
const PORT = 8794, MP = `ws://localhost:${PORT}`, SHOTS = process.env.SHOTS;
const results = [];
const check = (name, ok, info = '') => { results.push({ name, ok }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info ? '  [' + info + ']' : ''}`); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function client(browser, { phone = false, name } = {}) {
  const ctx = await browser.newContext(phone ? { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 } : { viewport: { width: 1280, height: 720 } });
  await ctx.addInitScript(n => {
    if (sessionStorage.getItem('seeded')) return; sessionStorage.setItem('seeded', '1');
    localStorage.clear(); localStorage.setItem('sz_onboard_done', '1'); localStorage.setItem('sz_tutorial_done', '1'); localStorage.setItem('sz_name', JSON.stringify(n));
    localStorage.setItem('sz_login', JSON.stringify({ last: new Date().toISOString().slice(0, 10), day: 1 }));
    localStorage.setItem('sz_settings', JSON.stringify({ quality: 'low', qMigrated: 1 }));
  }, name);
  const pg = await ctx.newPage(); pg.errors = [];
  pg.on('pageerror', e => pg.errors.push(String(e))); pg.on('console', m => { if (m.type() === 'error' && !/AudioContext|WebSocket/.test(m.text())) pg.errors.push(m.text()); });
  await pg.goto(`${BASE}?test=1&mp=${encodeURIComponent(MP)}${phone ? '&touch=1' : ''}`);
  await pg.waitForFunction(() => window.__game?.ready && document.getElementById('lobby').classList.contains('show'), null, { timeout: 90000 });
  return { ctx, pg };
}
const until = (pg, fn, arg, ms = 30000) => pg.waitForFunction(fn, arg, { timeout: ms, polling: 200 }).then(() => true, () => false);
const shot = (pg, n) => SHOTS ? pg.screenshot({ path: path.join(SHOTS, n + '.png') }).catch(() => {}) : null;
(async () => {
  const srv = spawn(process.execPath, [path.join(__dirname, '..', 'server', 'server.mjs')], { env: { ...process.env, PORT: String(PORT), BR_SIZE: '12', BR_DROP: '30', END_PAUSE: '6' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = ''; srv.stdout.on('data', d => { log += d; }); srv.stderr.on('data', d => { log += d; });
  await sleep(600);
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/chromium', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  try {
    const A = await client(browser, { name: 'Alpha' });
    await A.pg.evaluate(() => __game.netStart('obr'));
    let ok = await until(A.pg, () => __game.net.ready && __game.state.running && __game.br.on, null, 90000);
    let a = await A.pg.evaluate(() => __game.drop);
    check('desktop starts on the drop ship, not on the ground', ok && a.st === 'ride' && a.ship && Math.abs(a.pos[1] - 140) < 1, JSON.stringify({ st: a.st, ship: a.ship, pos: a.pos, el: a.el }));
    check('ride prompt shown', /DOORS OPEN|JUMP OUT/.test(a.prompt), a.prompt);
    await shot(A.pg, 'drop_desk_ride');
    const B = await client(browser, { phone: true, name: 'Bravo' });
    await B.pg.evaluate(() => __game.netStart('obr'));
    ok = await until(B.pg, () => __game.net.ready && __game.br.on, null, 90000);
    const [da, db] = await Promise.all([A.pg.evaluate(() => __game.drop), B.pg.evaluate(() => __game.drop)]);
    const dd = da.ship && db.ship ? Math.hypot(da.ship[0] - db.ship[0], da.ship[2] - db.ship[2]) : 1e9;
    check('phone boards the same ship (same room, ship within 6 m on both screens)', ok && db.st === 'ride' && dd < 6 && (await B.pg.evaluate(() => __game.net.room)) === (await A.pg.evaluate(() => __game.net.room)), JSON.stringify({ a: da.ship, b: db.ship, d: +dd.toFixed(1), st: db.st }));
    await shot(B.pg, 'drop_phone_ride');
    // the desktop jumps as soon as the doors open
    await until(A.pg, () => __game.drop.el > __game.drop.open + 0.5, null, 30000);
    await A.pg.keyboard.down('Space'); await sleep(150); await A.pg.keyboard.up('Space');
    ok = await until(A.pg, () => __game.drop.st === 'fall', null, 3000);
    a = await A.pg.evaluate(() => __game.drop);
    check('SPACE jumps out of the ship into the skydive', ok && a.pos[1] > 125, JSON.stringify({ st: a.st, pos: a.pos, el: a.el }));
    const meA = await A.pg.evaluate(() => __game.net.me);
    // steer forward and look down (dive) for a bit
    await A.pg.keyboard.down('KeyW'); await sleep(1200); await shot(A.pg, 'drop_desk_fall');
    ok = await until(B.pg, id => __game.drop.air.some(x => x[0] === id && x[1] === 1), meA, 8000);
    check('phone sees the desktop player skydiving / gliding in the sky', ok, JSON.stringify(await B.pg.evaluate(() => __game.drop.air.slice(0, 6))));
    // bots ride and jump too: count the ones the phone sees in the air while it still rides (the drop is long, so sample now too)
    const botsInAir = () => B.pg.evaluate(() => __game.drop.st === 'ride' ? __game.drop.air.filter(x => !x[1]).length : 0);
    let botsAir = await botsInAir();
    ok = await until(A.pg, () => __game.drop.st === 'glide' && __game.drop.glider, null, 35000);   // longer flight over the 456 m island
    a = await A.pg.evaluate(() => __game.drop);
    check('glider opens about 35 m above the ground', ok && a.agl <= 36 && a.agl > 5, JSON.stringify({ st: a.st, agl: a.agl, prompt: a.prompt }));
    await A.pg.evaluate(() => { __game.player.pitch = 0.9; }); await sleep(300); await shot(A.pg, 'drop_desk_glide_up');
    await A.pg.evaluate(() => { __game.player.pitch = -0.2; });
    const glB = await until(B.pg, id => __game.drop.air.some(x => x[0] === id && x[2] === 'glide'), meA, 6000);
    check('phone draws the desktop player under a glider', glB, JSON.stringify(await B.pg.evaluate(() => __game.drop.air.slice(0, 6))));
    ok = await until(A.pg, () => __game.drop.st === '' && __game.player.onGround, null, 25000);
    await A.pg.keyboard.up('KeyW');
    a = await A.pg.evaluate(() => ({ d: __game.drop, alive: __game.player.alive }));
    check('desktop lands on the island and can play (gun back in hand)', ok && a.alive && a.d.pos[1] < 40 && a.d.pos[0] > -112 && a.d.pos[0] < 344 && a.d.pos[2] > -112 && a.d.pos[2] < 344, JSON.stringify(a.d.pos));
    await shot(A.pg, 'drop_desk_landed');
    ok = await until(B.pg, id => { const p = __game.netObj(id); return p && p.alive && p.visible !== undefined && p.pos[1] < 25; }, meA, 8000);
    check('phone sees the landed desktop player on the ground', ok, JSON.stringify(await B.pg.evaluate(id => __game.netObj(id), meA)));
    for (let i = 0; i < 40 && (await B.pg.evaluate(() => __game.drop.st)) === 'ride'; i++) { botsAir = Math.max(botsAir, await botsInAir()); if (i === 5) await shot(B.pg, 'drop_phone_ride2'); await sleep(500); }
    check('phone sees bots skydiving / gliding while it still rides', botsAir > 0, `max in air at once=${botsAir}`);
    // the phone never pressed JUMP: auto-jump at the end of the line, then it lands
    ok = await until(B.pg, () => __game.drop.st !== 'ride', null, 40000);
    const bj = await B.pg.evaluate(() => __game.drop);
    check('phone auto-jumps at the end of the flight line', ok && bj.el >= bj.ride - 0.5, JSON.stringify({ st: bj.st, el: bj.el, ride: bj.ride }));
    await sleep(2500); await shot(B.pg, 'drop_phone_fall');
    ok = await until(B.pg, () => __game.drop.st === 'glide', null, 25000); if (ok) await shot(B.pg, 'drop_phone_glide');
    ok = await until(B.pg, () => __game.drop.st === '' && __game.player.alive, null, 30000);
    const bp = await B.pg.evaluate(() => __game.drop.pos);
    check('phone glides down and lands on the island', ok && bp[1] < 40, JSON.stringify(bp));
    // host bots: all landed, spread out
    ok = await until(A.pg, () => __game.drop.bots.every(b => b[0] === 3), null, 45000);
    const all = await A.pg.evaluate(() => __game.drop.bots), bots = all.filter(b => b[4]);   // live bots (some get shot down)
    const nn = bots.map((b, i) => Math.min(...bots.filter((_, j) => j !== i).map(c => Math.hypot(b[1] - c[1], b[3] - c[3]))));
    const avg = nn.reduce((s, v) => s + v, 0) / Math.max(1, nn.length);
    check('every bot landed on the island', ok && bots.length >= 8 && bots.every(b => b[2] < 40 && b[1] > -112 && b[1] < 344 && b[3] > -112 && b[3] < 344), JSON.stringify({ n: bots.length, dead: all.length - bots.length, landedAll: ok, bad: bots.filter(b => !(b[2] < 40 && b[1] > -112 && b[1] < 344 && b[3] > -112 && b[3] < 344)) }));
    check('bots landed spread out (average nearest bot > 25 m)', avg > 25, `avg=${avg.toFixed(1)} min=${Math.min(...nn).toFixed(1)}`);
    await shot(B.pg, 'drop_phone_landed');
    for (const [n, c] of [['desktop', A], ['phone', B]]) { const e = c.pg.errors.filter(x => !/favicon|404/.test(x)); check(`${n}: no page errors`, !e.length, e.slice(0, 3).join(' | ')); }
    await A.ctx.close(); await B.ctx.close();
  } catch (e) { check('test run', false, String(e).slice(0, 300)); }
  await browser.close(); srv.kill();
  console.log('--- server log ---\n' + log.split('\n').slice(-12).join('\n'));
  const f = results.filter(r => !r.ok).length; console.log(`\n${results.length - f}/${results.length} passed`); process.exit(f ? 1 : 0);
})();

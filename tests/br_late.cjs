// Battle royale capacity test: with MAX_BR=1 a player who comes after the drop takes over a bot in the running BR (its spot,
// health, armor, a rifle), a quitter is replaced by a bot where they stood, and when no bot can be taken the player goes to
// Team Deathmatch with a note.  Run (static server on :8765 as for run.cjs):  cd tests && node br_late.cjs
const { chromium } = require('playwright-core');
const { spawn } = require('child_process');
const path = require('path');
const BASE = process.env.SZ_URL || 'http://localhost:8765/index.html';
const PORT = 8794, PORT2 = 8795, PORT3 = 8796;
let MP = `ws://localhost:${PORT}`;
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
const until = (pg, fn, arg, ms = 30000) => pg.waitForFunction(fn, arg, { timeout: ms, polling: 250 }).then(() => true, () => false);
const annText = pg => pg.evaluate(() => [...document.querySelectorAll('*')].filter(e => e.children.length === 0 && e.classList.contains('on')).map(e => e.textContent).join(' | '));
(async () => {
  const env = (port, size) => ({ env: { ...process.env, PORT: String(port), BR_SIZE: String(size), BR_DROP: '4', MAX_BR: '1' }, stdio: ['ignore', 'pipe', 'pipe'] });
  const srv = spawn(process.execPath, [path.join(__dirname, '..', 'server', 'server.mjs')], env(PORT, 12));
  const srv2 = spawn(process.execPath, [path.join(__dirname, '..', 'server', 'server.mjs')], env(PORT2, 6));   // 6 players: too few left to take a bot over
  const e3 = env(PORT3, 12); e3.env.TAKEOVER = '0'; e3.env.BOT_HITS = '0'; const srv3 = spawn(process.execPath, [path.join(__dirname, '..', 'server', 'server.mjs')], e3);   // no bot takeovers: late BR players wait in TDM
  let log = ''; for (const s of [srv, srv2, srv3]) { s.stdout.on('data', d => { log += d; }); s.stderr.on('data', d => { log += d; }); }
  await sleep(600);
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/chromium', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  try {
    const A = await client(browser, { name: 'Alpha' });
    await A.pg.evaluate(() => __game.netStart('obr'));
    let ok = await until(A.pg, () => __game.net.ready && __game.br.on && __game.net.host && __game.net.roster === 11, null, 90000);
    check('host drops into a BR with 11 bots', ok);
    await sleep(9000);                                                             // drop window over, the bots walk off to loot
    const B = await client(browser, { name: 'Bravo' });
    await B.pg.evaluate(() => __game.netStart('obr'));
    ok = await until(B.pg, () => __game.net.ready && __game.br.on && __game.state.running, null, 90000);
    const b = await B.pg.evaluate(() => ({ net: __game.net, hp: __game.state.hp, pos: __game.state.pos, slots: __game.br.slots, alive: __game.player.alive }));
    await sleep(2900); const ann = await annText(B.pg);
    check('late player takes a bot\'s place in the running BR (same room, 12 players, a rifle)', ok && b.net.room === (await A.pg.evaluate(() => __game.net.room)) && b.net.ents === 12 && b.slots[0] === 'ar7_lance' && b.alive && b.pos[1] > -20, JSON.stringify({ room: b.net.room, ents: b.net.ents, slots: b.slots, hp: b.hp, pos: b.pos.map(v => +v.toFixed(1)) }));
    check('late player is told they joined a match in progress', /IN PROGRESS/.test(ann), ann);
    ok = await until(A.pg, () => __game.net.roster === 10, null, 10000);
    const me = b.net.me;
    ok = ok && await until(A.pg, id => { const o = __game.netObj(id); return o && o.alive; }, me, 15000);
    const bp = await A.pg.evaluate(id => __game.netObj(id)?.pos, me);
    const dd = bp ? Math.hypot(bp[0] - b.pos[0], bp[2] - b.pos[2]) : 99;
    check('the host drops that bot and sees the new player where it stood', ok && dd < 6, JSON.stringify({ roster: await A.pg.evaluate(() => __game.net.roster), d: +dd.toFixed(1) }));
    const last = await B.pg.evaluate(() => __game.state.pos);
    await B.ctx.close();
    ok = await until(A.pg, () => __game.net.roster === 11, null, 10000);
    const near = await A.pg.evaluate(p => __game.state.enemies.filter(e => e.alive).map(e => Math.hypot(e.pos[0] - p[0], e.pos[2] - p[2])).sort((x, y) => x - y)[0], last);
    check('a quitter is replaced by a host bot where they stood', ok && near < 8, JSON.stringify({ roster: await A.pg.evaluate(() => __game.net.roster), nearest: near && +near.toFixed(1) }));
    // second server (6-player BRs): after the drop nobody can take a bot over (too few alive), so a BR player goes to TDM
    MP = `ws://localhost:${PORT2}`;
    const H = await client(browser, { name: 'Hotel' });
    await H.pg.evaluate(() => __game.netStart('obr'));
    ok = await until(H.pg, () => __game.net.ready && __game.br.on, null, 90000);
    await sleep(6000);
    const C = await client(browser, { name: 'Charlie' });
    await C.pg.evaluate(() => __game.netStart('obr'));
    ok = ok && await until(C.pg, () => __game.net.ready && __game.state.running, null, 90000);
    const c = await C.pg.evaluate(() => ({ mode: __game.net.mode, br: __game.br.on, teams: document.body.classList.contains('teams') }));
    await sleep(2800); const ann2 = await annText(C.pg);
    check('BR full: the player goes to Team Deathmatch and is told why', ok && c.mode === 'tdm' && !c.br && c.teams && /FULL/.test(ann2), JSON.stringify({ ...c, ann: ann2 }));
    for (const [n, x] of [['host', A], ['tdm player', C], ['host 2', H]]) { const e = x.pg.errors.filter(y => !/favicon|404/.test(y)); check(`${n}: no page errors`, !e.length, e.slice(0, 3).join(' | ')); }
    await A.ctx.close(); await C.ctx.close(); await H.ctx.close();
    // third server (no bot takeovers): a player waiting in TDM gets the slot of a BR player who quits
    MP = `ws://localhost:${PORT3}`;
    const X = await client(browser, { name: 'Xray' }), Y = await client(browser, { name: 'Yankee' });
    await X.pg.evaluate(() => __game.netStart('obr')); await Y.pg.evaluate(() => __game.netStart('obr'));
    ok = await until(X.pg, () => __game.net.ready && __game.br.on, null, 90000) && await until(Y.pg, () => __game.net.ready && __game.br.on, null, 90000);
    await sleep(6000);                                                              // drop over
    ok = ok && await until(Y.pg, () => __game.drop.st === '' && __game.player.onGround, null, 80000);   // Yankee rides the drop ship and lands first (auto-jump)
    const W = await client(browser, { name: 'Whiskey' });
    await W.pg.evaluate(() => __game.netStart('obr'));
    ok = ok && await until(W.pg, () => __game.net.ready && __game.state.running && __game.net.mode === 'tdm', null, 90000);
    check('no takeover possible: the late player waits in TDM', ok);
    const yp = await Y.pg.evaluate(() => ({ pos: __game.state.pos, alive: __game.player.alive }));
    await Y.ctx.close();
    ok = await until(W.pg, () => __game.net.mode === 'br' && __game.net.ready && __game.br.on && __game.state.running, null, 60000);
    const w = await W.pg.evaluate(() => ({ room: __game.net.room, pos: __game.state.pos, slots: __game.br.slots, teams: document.body.classList.contains('teams') }));
    const dq = Math.hypot(w.pos[0] - yp.pos[0], w.pos[2] - yp.pos[2]);
    check('a BR player quits: the waiting TDM player is moved into their slot (their spot)', ok && yp.alive && dq < 3 && !w.teams && w.room === (await X.pg.evaluate(() => __game.net.room)), JSON.stringify({ ...w, d: +dq.toFixed(1) }));
    const wr = await X.pg.evaluate(() => __game.net.roster);
    check('no bot was added for the quitter (the host still runs 10 bots)', wr === 10, `roster=${wr}`);
    for (const [n, x] of [['host 3', X], ['moved player', W]]) { const e = x.pg.errors.filter(y => !/favicon|404/.test(y)); check(`${n}: no page errors`, !e.length, e.slice(0, 3).join(' | ')); }
    await X.ctx.close(); await W.ctx.close();
  } catch (e) { check('test run', false, String(e).slice(0, 300)); }
  await browser.close(); srv.kill(); srv2.kill(); srv3.kill();
  console.log('--- server log ---\n' + log.split('\n').slice(-16).join('\n'));
  const f = results.filter(r => !r.ok).length; console.log(`\n${results.length - f}/${results.length} passed`); process.exit(f ? 1 : 0);
})();

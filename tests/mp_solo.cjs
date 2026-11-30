// Online Free For All + Gun Run: starts server/server.mjs, two real game clients (desktop + phone) in the same room.
// Run (static server on :8765 as for run.cjs):  cd tests && node mp_solo.cjs
const { chromium } = require('playwright-core');
const { spawn } = require('child_process');
const path = require('path');
const BASE = process.env.SZ_URL || 'http://localhost:8765/index.html';
const PORT = 8791, MP = process.env.SZ_MP || `ws://localhost:${PORT}`;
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
  pg.on('pageerror', e => pg.errors.push(String(e))); pg.on('console', m => { if (m.type() === 'error' && !/AudioContext|WebSocket/.test(m.text())) pg.errors.push(m.text()); });
  await pg.goto(`${BASE}${BASE.includes('?') ? '&' : '?'}test=1&mp=${encodeURIComponent(mp)}${phone ? '&touch=1' : ''}`);
  await pg.waitForFunction(() => window.__game?.ready && document.getElementById('lobby').classList.contains('show'), null, { timeout: 90000 });
  return { ctx, pg };
}
const net = pg => pg.evaluate(() => __game.net);
const until = (pg, fn, arg, ms = 30000) => pg.waitForFunction(fn, arg, { timeout: ms, polling: 200 }).then(() => true, () => false);
async function shootAt(A, B) {                                                     // A walks up to B and holds fire until B is down (or 8 s)
  for (let i = 0; i < 8; i++) {
    const pB = await B.pg.evaluate(() => __game.state.pos);
    await A.pg.evaluate(([x, y, z]) => { __game.teleport(x + 3, y, z); __game.lookAt(x, y + 1.2, z); __game.mouse('l', true); }, pB);
    await sleep(1000);
    if (!(await B.pg.evaluate(() => __game.player.alive))) break;
  }
  await A.pg.evaluate(() => __game.mouse('l', false));
}

(async () => {
  const local = !process.env.SZ_MP;
  const srv = local ? spawn(process.execPath, [path.join(__dirname, '..', 'server', 'server.mjs')], { env: { ...process.env, PORT: String(PORT), ROUND_TIME: '70', END_PAUSE: '6', BOT_HITS: '0' }, stdio: ['ignore', 'pipe', 'pipe'] }) : null;
  let log = ''; srv?.stdout.on('data', d => { log += d; }); srv?.stderr.on('data', d => { log += d; });
  await sleep(600);
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/chromium', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  try {
    // 1. the lobby lists the two new online modes
    const A = await client(browser, { name: 'Alpha' });
    check('mode menu lists FREE FOR ALL + GUN RUN once each', await A.pg.evaluate(() => { document.getElementById('lmsBtn').click(); const ok = ['dm', 'gun'].every(k => document.querySelectorAll(`#modeMenu .mmCard[data-m=${k}]`).length === 1); __game.modeMenu(false); return ok; }));

    // 2. Free For All: desktop hosts, 7 bots; the phone joins the same room and everyone is on their own team
    await A.pg.evaluate(() => __game.netStart('odm'));
    let ok = await until(A.pg, () => __game.net.ready && __game.state.running);
    let a = await net(A.pg);
    check('FFA: desktop joins at once and hosts 7 bots', ok && a.mode === 'ffa' && a.host && a.ents === 8 && a.aiBots === 7, JSON.stringify(a));
    const B = await client(browser, { phone: true, name: 'Bravo' });
    await B.pg.evaluate(() => __game.netStart('odm'));
    ok = await until(B.pg, () => __game.net.ready && __game.state.running);
    await sleep(2500);
    let b = await net(B.pg); a = await net(A.pg);
    check('FFA: phone joins the same room, a bot steps out (8 total)', ok && b.room === a.room && a.ents === 8 && b.ents === 8 && !b.host, JSON.stringify({ a: [a.room, a.ents], b: [b.room, b.ents] }));
    check('FFA: everyone is on their own team, no allies, free-for-all HUD', await B.pg.evaluate(() => __game.allies.length === 0 && !__game.DM.tdm && !document.body.classList.contains('teams') && __game.NET.team.startsWith('p') && new Set([...__game.NET.ents.values()].map(e => e.team)).size === 8));
    check('FFA: phone sees the host + 6 bots as red puppets', b.puppets >= 7 && b.stuck === 0, JSON.stringify(b));

    // 3. a kill goes through the server and counts on both scoreboards
    const k0 = await A.pg.evaluate(() => __game.state.stats.kills);
    await shootAt(A, B);
    ok = await until(A.pg, k => __game.state.stats.kills > k, k0, 6000);
    const meA = a.me, kOnB = await B.pg.evaluate(id => __game.NET.ents.get(id)?.k || 0, meA);
    const st = local ? await fetch(`http://localhost:${PORT}/stats`).then(r => r.json()).then(j => Object.fromEntries(Object.entries(j).filter(([k]) => /^rej_|hits/.test(k)))).catch(() => ({})) : {};
    check('FFA: host kills the phone player, the server counts it for both', ok && kOnB >= 1, JSON.stringify({ kills: await A.pg.evaluate(() => __game.state.stats.kills), kOnB, st, posA: await A.pg.evaluate(() => __game.state.pos), posB: await B.pg.evaluate(() => __game.state.pos), hpB: await B.pg.evaluate(() => __game.state.hp) }));
    ok = await until(B.pg, () => __game.player.alive, null, 12000);
    check('FFA: the phone player respawns', ok);

    // 4. round end: both see the result screen and the next round starts in the same room
    ok = await until(A.pg, () => document.getElementById('end').classList.contains('show'), null, 90000);
    const endTxt = ok ? await A.pg.textContent('#again') : '';
    const title = ok ? await A.pg.textContent('#rankBadge') : '';
    check('FFA: round ends for both with a NEXT ROUND countdown', ok && /NEXT ROUND|STARTING/.test(endTxt) && await B.pg.evaluate(() => document.getElementById('end').classList.contains('show')), `${endTxt} | ${title}`);
    ok = await until(A.pg, () => __game.state.running && __game.net.ready, null, 40000) && await until(B.pg, () => __game.state.running && __game.net.ready, null, 20000);
    a = await net(A.pg); b = await net(B.pg);
    check('FFA: next round starts by itself, same room', ok && a.room === b.room && a.mode === 'ffa', JSON.stringify([a.room, b.room]));
    for (const [n, c] of [['FFA desktop', A], ['FFA phone', B]]) { const e = c.pg.errors.filter(x => !/favicon|404/.test(x)); check(`${n}: no page errors`, !e.length, e.slice(0, 3).join(' | ')); }
    await A.ctx.close(); await B.ctx.close();

    // 5. Gun Run: a kill moves you up the ladder (server-checked weapon)
    const G1 = await client(browser, { name: 'Gun1' }), G2 = await client(browser, { phone: true, name: 'Gun2' });
    await G1.pg.evaluate(() => __game.netStart('ogun')); ok = await until(G1.pg, () => __game.net.ready && __game.state.running);
    await G2.pg.evaluate(() => __game.netStart('ogun')); ok = ok && await until(G2.pg, () => __game.net.ready && __game.state.running);
    await sleep(2500);
    const g1 = await net(G1.pg), g2 = await net(G2.pg);
    check('Gun Run: both in the same online room, first gun is the AR7', ok && g1.mode === 'gun' && g1.room === g2.room && await G1.pg.evaluate(() => __game.DM.gun && __game.weapon === 'ar7_lance' && __game.gunI === 0), JSON.stringify([g1.room, g2.room]));
    const gk0 = await G1.pg.evaluate(() => __game.state.stats.kills);
    await shootAt(G1, G2);
    ok = await until(G1.pg, k => __game.state.stats.kills > k, gk0, 6000);
    const gs = await G1.pg.evaluate(() => ({ gunI: __game.gunI, w: __game.weapon }));
    check('Gun Run: a confirmed kill moves the shooter to gun 2', ok && gs.gunI >= 1 && gs.w === __game_ladder(gs.gunI), JSON.stringify(gs));
    const tgt = await G2.pg.evaluate(() => __game.DM.target);
    check('Gun Run: target is the 10-gun ladder from the server', tgt === 10, String(tgt));
    for (const [n, c] of [['Gun desktop', G1], ['Gun phone', G2]]) { const e = c.pg.errors.filter(x => !/favicon|404/.test(x)); check(`${n}: no page errors`, !e.length, e.slice(0, 3).join(' | ')); }
    await G1.ctx.close(); await G2.ctx.close();

    // 6. server asleep / down: the same mode against bots, no dead end
    if (local) {
      const F = await client(browser, { name: 'Off', mp: 'ws://localhost:1' });
      await F.pg.evaluate(() => __game.netStart('ogun'));
      ok = await until(F.pg, () => __game.state.running, null, 90000);
      check('server down: Gun Run starts against bots instead', ok && await F.pg.evaluate(() => !__game.NET.on && __game.DM.gun && __game.DM.roster.length > 0));
      await F.ctx.close();
    }
  } catch (e) { check('test run', false, String(e).slice(0, 300)); }
  await browser.close(); srv?.kill();
  if (log) console.log('--- server log ---\n' + log.split('\n').slice(-20).join('\n'));
  const f = results.filter(r => !r.ok).length; console.log(`\n${results.length - f}/${results.length} passed`); process.exit(f ? 1 : 0);
})();
const LADDER = ['ar7_lance', 'kestrel_bp', 'grinder_lmg', 'warden_br', 'hailstorm_mg', 'bulldog_r6', 'longshot_bolt', 'javelin_amr', 'harrow_45', 'vex_p9'];
function __game_ladder(i) { return LADDER[i]; }

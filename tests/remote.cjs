// Online test against a DEPLOYED server (e.g. Render): real game clients (desktop + phone) play online TDM and Battle Royale.
// Does not start a server. Game is served locally (python3 tools/serve.py).
//   cd tests && MP_URL=wss://blastline-server-37xa.onrender.com node remote.cjs
const { chromium } = require('playwright-core');
const BASE = process.env.SZ_URL || 'http://localhost:8765/index.html';
const MP = process.env.MP_URL; if (!MP) { console.error('set MP_URL=wss://...'); process.exit(2); }
const HTTP = MP.replace(/^ws/, 'http');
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
const net = pg => pg.evaluate(() => __game.net);
const until = (pg, fn, arg, ms = 30000) => pg.waitForFunction(fn, arg, { timeout: ms, polling: 200 }).then(() => true, () => false);
const stats = async () => (await fetch(HTTP + '/stats')).json();
const noErr = (n, c) => { const e = c.pg.errors.filter(x => !/favicon|404/.test(x)); check(`${n}: no page errors`, !e.length, e.slice(0, 3).join(' | ')); };

(async () => {
  const t0 = Date.now(); const h = await (await fetch(HTTP + '/')).json();
  check('server answers GET / (awake)', h.ok && h.v === 2, `${JSON.stringify(h)} in ${Date.now() - t0} ms`);
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/chromium', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  try {
    // ---- Team Deathmatch ----
    const A = await client(browser, { name: 'Alpha' });
    const tj = Date.now();
    await A.pg.evaluate(() => __game.netStart('otdm'));
    let ok = await until(A.pg, () => __game.net.ready && __game.state.running);
    let a = await net(A.pg);
    check('TDM: desktop joins a room and hosts 7 bots', ok && a.host && a.ents === 8 && a.aiBots === 7, `join ${Date.now() - tj} ms, ${JSON.stringify({ room: a.room, ents: a.ents, ai: a.aiBots })}`);
    const B = await client(browser, { phone: true, name: 'Bravo' });
    await B.pg.evaluate(() => __game.netStart('otdm'));
    ok = await until(B.pg, () => __game.net.ready && __game.state.running);
    await sleep(2500);
    await until(B.pg, () => __game.net.stuck === 0 && __game.net.livePuppets >= 3, null, 5000);
    let b = await net(B.pg); a = await net(A.pg);
    check('TDM: phone joins the same room, other team', ok && b.room === a.room && b.team !== a.team && b.ents === 8, JSON.stringify({ ra: a.room, rb: b.room, ta: a.team, tb: b.team }));
    check('TDM: phone sees host + bots as puppets', b.puppets >= 7 && b.stuck === 0, JSON.stringify({ p: b.puppets, live: b.livePuppets, stuck: b.stuck }));
    await until(A.pg, () => __game.state.hp > 0, null, 8000); await sleep(800);
    const posA = await A.pg.evaluate(() => __game.state.pos), seen = await B.pg.evaluate(id => __game.netObj(id), a.me);
    const dd = seen ? Math.hypot(seen.pos[0] - posA[0], seen.pos[2] - posA[2]) : 99;
    check('TDM: host position reaches the phone over the internet (< 1.5 m off)', dd < 1.5, `d=${dd.toFixed(2)}`);
    await A.pg.evaluate(() => { const p = __game.state.pos, x0 = p[0], z0 = p[2], t0 = performance.now() / 1000;
      window.__walkFn = (pos, t) => { const d = 2.5 - Math.abs(((t - t0) * 5) % 10 - 5); pos.x = x0 + d; pos.z = z0; }; });
    const tr = await B.pg.evaluate(id => new Promise(res => { const N = __game.NET; N.trace = []; N.traceId = id; setTimeout(() => { N.traceId = 0; res(N.trace.map(q => [q[0], q[1], q[2]])); }, 4000); }), a.me);
    await A.pg.evaluate(() => { window.__walkFn = null; });
    const lo = Math.min(...tr.map(q => q[1])), hi = Math.max(...tr.map(q => q[1])), span = hi - lo, sp = [];
    for (let i = 1; i < tr.length; i++) { const dt = (tr[i][0] - tr[i - 1][0]) / 1000, x = (tr[i][1] + tr[i - 1][1]) / 2; if (dt > 0 && x > lo + 0.6 && x < hi - 0.6) sp.push(Math.hypot(tr[i][1] - tr[i - 1][1], tr[i][2] - tr[i - 1][2]) / dt); }
    const mean = sp.reduce((x, y) => x + y, 0) / Math.max(1, sp.length), jerk = sp.filter(v => Math.abs(v - 5) > 2.5).length / Math.max(1, sp.length);
    check('TDM: walking player moves smoothly on the other screen', span > 3 && Math.abs(mean - 5) < 1.2 && jerk < 0.2, JSON.stringify({ span: +span.toFixed(1), mean: +mean.toFixed(2), jerk: +jerk.toFixed(2) }));
    const pB = await B.pg.evaluate(() => __game.state.pos);
    await A.pg.evaluate(([x, y, z]) => { __game.teleport(x + 3, y, z); __game.lookAt(x, y + 1.2, z); }, pB);
    await B.pg.evaluate(() => { __game.teleport(...__game.state.pos); });
    await sleep(600);
    await A.pg.evaluate(([x, y, z]) => { __game.lookAt(x, y + 1.2, z); __game.mouse('l', true); }, pB);
    await sleep(1800); await A.pg.evaluate(() => __game.mouse('l', false));
    const hb = await B.pg.evaluate(() => ({ hp: __game.state.hp, alive: __game.player.alive }));
    check('TDM: host shoots phone, server applies the damage', hb.hp < 100 || !hb.alive, JSON.stringify(hb));
    noErr('TDM desktop', A); noErr('TDM phone', B);
    await A.ctx.close(); await B.ctx.close(); await sleep(1500);

    // ---- Battle Royale ----
    const C = await client(browser, { name: 'Charlie' });
    const bj = Date.now();
    await C.pg.evaluate(() => __game.netStart('obr'));
    ok = await until(C.pg, () => __game.net.ready && __game.state.running && __game.br.on, null, 90000);
    let c = await C.pg.evaluate(() => ({ net: __game.net, br: __game.br }));
    check('BR: desktop drops onto Island Ring, bots fill to 50', ok && c.net.mode === 'br' && c.net.ents === 50 && c.net.aiBots === 49, `join ${Date.now() - bj} ms, ${JSON.stringify({ ents: c.net.ents, ai: c.net.aiBots, drop: c.br.drop })}`);
    const D = await client(browser, { phone: true, name: 'Delta' });
    await D.pg.evaluate(() => __game.netStart('obr'));
    ok = await until(D.pg, () => __game.net.ready && __game.br.on, null, 90000);
    const d = await D.pg.evaluate(() => ({ net: __game.net, loot: __game.brLoot() })), lc = await C.pg.evaluate(() => __game.brLoot());
    check('BR: phone joins the same match during the drop', ok && d.net.room === c.net.room && d.net.ents === 50, JSON.stringify({ r: [c.net.room, d.net.room], ents: d.net.ents }));
    check('BR: both clients see the same loot', JSON.stringify(lc.map(x => x.slice(0, 5))) === JSON.stringify(d.loot.map(x => x.slice(0, 5))), `${lc.length} vs ${d.loot.length}`);
    const gun = lc.find(x => !['med', 'armor'].includes(x[1]) && !x[5] && x[1] !== 'vex_p9');
    await C.pg.evaluate(g => __game.teleport(g[2], g[3] + 0.1, g[4]), gun);
    ok = await until(C.pg, w => __game.br.slots[0] === w, gun[1], 6000);
    const tk = await D.pg.evaluate(i => __game.brLoot()[i][5], gun[0]);
    check('BR: picking up a gun (server confirms, gone for the phone)', ok && tk, JSON.stringify({ gun: gun[1], seenTaken: tk }));
    ok = await until(C.pg, () => __game.brLoot().filter(x => x[5]).length >= 4, null, 30000);
    check('BR: bots pick up loot', ok, `taken=${await C.pg.evaluate(() => __game.brLoot().filter(x => x[5]).length)}`);
    // play 60 s with 2 humans + 48 bots, then read server CPU/stats
    const s0 = await stats(); await sleep(60000); const s1 = await stats();
    const cn = await net(C.pg), dn = await net(D.pg);
    check('BR: both still connected after 60 s of play', cn.ready && dn.ready && cn.room === dn.room, JSON.stringify({ c: cn.ready, d: dn.ready }));
    console.log('server stats after BR minute:', JSON.stringify({ ...s1, outBy: undefined }));
    const pD = await D.pg.evaluate(() => __game.state.pos), seenD = await C.pg.evaluate(id => __game.netObj(id), dn.me);
    const dd2 = seenD ? Math.hypot(seenD.pos[0] - pD[0], seenD.pos[2] - pD[2]) : 99;
    check('BR: phone position reaches desktop (< 1.5 m off)', dd2 < 1.5, `d=${dd2.toFixed(2)}`);
    if (process.env.SHOTS) { await C.pg.screenshot({ path: process.env.SHOTS + '/remote_br_desk.png' }); await D.pg.screenshot({ path: process.env.SHOTS + '/remote_br_phone.png' }); }
    noErr('BR desktop', C); noErr('BR phone', D);
    await C.ctx.close(); await D.ctx.close();
  } catch (e) { check('test run', false, String(e).slice(0, 300)); }
  await browser.close();
  const f = results.filter(r => !r.ok).length; console.log(`\n${results.length - f}/${results.length} passed`); process.exit(f ? 1 : 0);
})();

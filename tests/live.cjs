// End-to-end check of the PUBLIC web build (Vercel /play/, or site/.out served locally) with NO ?mp= parameter:
// the page must find the online server by itself. Desktop + phone clients play every mode.
//   cd tests && SZ_URL=https://strike-zone-kappa.vercel.app/play/ node live.cjs
//   (local: node site/build.mjs && python3 -m http.server 8090 -d site/.out, then SZ_URL=http://localhost:8090/play/)
const { chromium } = require('playwright-core');
const BASE = process.env.SZ_URL || 'https://strike-zone-kappa.vercel.app/play/';
const results = [];
const check = (name, ok, info = '') => { results.push({ name, ok }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info ? '  [' + info + ']' : ''}`); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = (pg, fn, arg, ms = 30000) => pg.waitForFunction(fn, arg, { timeout: ms, polling: 250 }).then(() => true, () => false);
const PHONE = { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' };
async function client(browser, { phone = false, name, test = true } = {}) {
  const ctx = await browser.newContext(phone ? PHONE : { viewport: { width: 1280, height: 720 } });
  await ctx.addInitScript(n => {
    if (sessionStorage.getItem('seeded')) return; sessionStorage.setItem('seeded', '1');
    localStorage.clear(); localStorage.setItem('sz_onboard_done', '1'); localStorage.setItem('sz_tutorial_done', '1'); localStorage.setItem('sz_name', JSON.stringify(n));
    localStorage.setItem('sz_login', JSON.stringify({ last: new Date().toISOString().slice(0, 10), day: 1 }));
    localStorage.setItem('sz_settings', JSON.stringify({ quality: 'low', qMigrated: 1 }));
  }, name);
  const pg = await ctx.newPage(); pg.errors = []; pg.ws = [];
  pg.on('pageerror', e => pg.errors.push(String(e))); pg.on('console', m => { if (m.type() === 'error' && !/AudioContext|WebSocket|favicon|404|ERR_|Failed to load resource/.test(m.text())) pg.errors.push(m.text()); });
  pg.on('websocket', w => pg.ws.push(w.url()));
  await pg.goto(BASE + (test ? `?test=1${phone ? '&touch=1' : ''}` : ''));
  await pg.waitForFunction(() => window.__game?.ready && document.getElementById('lobby').classList.contains('show'), null, { timeout: 120000 });
  return { ctx, pg };
}
const net = pg => pg.evaluate(() => __game.net);
const noErr = (n, c) => { check(`${n}: no page errors`, !c.pg.errors.length, c.pg.errors.slice(0, 3).join(' | ')); };

async function pair(browser, key, label) {                          // desktop + phone join the same online match
  const A = await client(browser, { name: 'Desk' + label });
  await A.pg.evaluate(k => __game.netStart(k), key);
  let ok = await until(A.pg, () => __game.net.ready && __game.state.running, null, 120000);
  const a = await net(A.pg);
  check(`${label}: desktop joins (no ?mp=)`, ok && a.on, JSON.stringify({ mode: a.mode, room: a.room, ents: a.ents, ws: A.pg.ws[0] }));
  const B = await client(browser, { phone: true, name: 'Phone' + label });
  await B.pg.evaluate(k => __game.netStart(k), key);
  ok = await until(B.pg, () => __game.net.ready && __game.state.running, null, 120000);
  await sleep(3000);
  const b = await net(B.pg), a2 = await net(A.pg);
  check(`${label}: phone joins the SAME match`, ok && b.room === a2.room && b.mode === a2.mode, JSON.stringify({ ra: a2.room, rb: b.room, mode: b.mode, ents: b.ents, teams: [a2.team, b.team] }));
  const posA = await A.pg.evaluate(() => __game.state.pos), seen = await B.pg.evaluate(id => __game.netObj(id), a2.me);
  const d = seen ? Math.hypot(seen.pos[0] - posA[0], seen.pos[2] - posA[2]) : 99;
  check(`${label}: phone sees the desktop player where they are`, d < 2, `d=${d.toFixed(2)} alive=${seen?.alive}`);
  return { A, B, a: a2, b };
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/chromium', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  try {
    // ---- a plain visitor: no test flag, no ?mp= ----
    const P = await client(browser, { name: 'Plain', test: false });
    const info = await P.pg.evaluate(() => ({ mp: window.BLASTLINE_MP, modes: (document.getElementById('lmsBtn').click(), [...document.querySelectorAll('#modeMenu .mmCard')].map(b => b.dataset.m)) }));
    check('plain link: server URL built in', /^wss:\/\//.test(info.mp || ''), info.mp);
    check('plain link: mode menu is BR, TDM, Hill, FFA, Gun Run (once each, all online)', info.modes.join() === 'br,tdm,hill,dm,gun', info.modes.join(','));
    // pick Battle Royale through the real lobby UI and press PLAY
    await P.pg.evaluate(() => document.getElementById('modeMenu')?.classList.contains('show') || document.getElementById('lmsBtn').click()); await sleep(300);
    await P.pg.click('#modeMenu .mmCard[data-m="br"]').catch(e => console.log('click mode:', e.message)); await sleep(500);
    const playSel = await P.pg.evaluate(() => { const b = document.getElementById('lPlay') || document.querySelector('#lobby .play, #lobby button.play'); return b ? '#' + b.id : null; });
    if (playSel) await P.pg.click(playSel).catch(e => console.log('click play:', e.message));
    let ok = await until(P.pg, () => __game.net.ready && __game.state.running, null, 120000);
    const pn = await net(P.pg);
    check('plain link: lobby UI -> Battle Royale starts online', ok && pn.mode === 'br', JSON.stringify({ play: playSel, mode: pn.mode, ents: pn.ents, room: pn.room }));
    noErr('plain link', P); await P.ctx.close();

    // ---- online TDM ----
    let r = await pair(browser, 'otdm', 'TDM');
    check('TDM: desktop and phone on opposite teams, 8 in room', r.a.team !== r.b.team && r.b.ents === 8, JSON.stringify({ t: [r.a.team, r.b.team], ents: r.b.ents }));
    const pB = await r.B.pg.evaluate(() => __game.state.pos);
    await r.A.pg.evaluate(([x, y, z]) => { __game.teleport(x + 3, y, z); __game.lookAt(x, y + 1.2, z); }, pB);
    await r.B.pg.evaluate(() => { __game.teleport(...__game.state.pos); }); await sleep(800);
    await r.A.pg.evaluate(([x, y, z]) => { __game.lookAt(x, y + 1.2, z); __game.mouse('l', true); }, pB);
    await sleep(1800); await r.A.pg.evaluate(() => __game.mouse('l', false));
    const hb = await r.B.pg.evaluate(() => ({ hp: __game.state.hp, alive: __game.player.alive }));
    check('TDM: desktop shoots phone, damage lands', hb.hp < 100 || !hb.alive, JSON.stringify(hb));
    noErr('TDM desktop', r.A); noErr('TDM phone', r.B); await r.A.ctx.close(); await r.B.ctx.close(); await sleep(1500);

    // ---- online Hold the Hill ----
    r = await pair(browser, 'ohill', 'HILL');
    const hl = await r.A.pg.evaluate(() => __game.net), hp = await r.B.pg.evaluate(() => __game.net);
    check('HILL: mode is hill, both see the same hill spot', hl.mode === 'hill' && hl.hill && hp.hill && Math.hypot(hl.hill[0] - hp.hill[0], hl.hill[2] - hp.hill[2]) < 0.5 || (r.a.team !== r.b.team && hl.hill && hp.hill && Math.hypot(hl.hill[0] + hp.hill[0], hl.hill[2] + hp.hill[2]) < 0.5), JSON.stringify({ a: hl.hill, b: hp.hill, mode: hl.mode }));
    noErr('HILL desktop', r.A); noErr('HILL phone', r.B); await r.A.ctx.close(); await r.B.ctx.close(); await sleep(1500);

    // ---- Battle Royale ----
    r = await pair(browser, 'obr', 'BR');
    const lc = await r.A.pg.evaluate(() => __game.brLoot()), ld = await r.B.pg.evaluate(() => __game.brLoot());
    check('BR: both clients see the same loot', lc.length > 0 && JSON.stringify(lc.map(x => x.slice(0, 5))) === JSON.stringify(ld.map(x => x.slice(0, 5))), `${lc.length} vs ${ld.length}`);
    check('BR: room filled to 50 with bots', r.b.ents === 50, `ents=${r.b.ents}`);
    await sleep(20000);
    const ca = await net(r.A.pg), cb = await net(r.B.pg);
    check('BR: both still connected after 20 s', ca.ready && cb.ready && ca.room === cb.room, JSON.stringify({ a: ca.ready, b: cb.ready }));
    if (process.env.SHOTS) { await r.A.pg.screenshot({ path: process.env.SHOTS + '/live_br_desk.png' }); await r.B.pg.screenshot({ path: process.env.SHOTS + '/live_br_phone.png' }); }
    noErr('BR desktop', r.A); noErr('BR phone', r.B); await r.A.ctx.close(); await r.B.ctx.close();

    // ---- single player: Gun Run, TDM vs bots, FFA (desktop + phone) ----
    for (const phone of [false, true]) {
      const S = await client(browser, { phone, name: 'Solo' });
      for (const k of ['gun', 'tdm', 'dm', 'hill']) {
        await S.pg.evaluate(k => { __game.netLeave?.(); }, k).catch(() => {});
        await S.pg.evaluate(() => { __game.RC.mmWait = 4; document.getElementById('lmsBtn').click(); });
        await S.pg.evaluate(k => { document.querySelector(`#modeMenu .mmCard[data-m="${k}"]`)?.click(); }, k); await sleep(300);
        await S.pg.evaluate(() => document.getElementById('lPlay')?.click());
        const ok2 = await until(S.pg, () => __game.state.running && !__game.net.on, null, 60000);
        const st = await S.pg.evaluate(() => ({ en: __game.state.enemies.length, gun: __game.gunI, hill: !!__game.hill, net: __game.net.on }));
        let extra = true;
        if (k === 'gun') { const w0 = await S.pg.evaluate(() => __game.weapon); await S.pg.evaluate(() => __game.fragOne()); await sleep(800); const w1 = await S.pg.evaluate(() => __game.weapon); extra = w0 !== w1; st.w = [w0, w1]; }
        check(`${phone ? 'phone' : 'desktop'} alone in ${k}: searches, then plays vs bots`, ok2 && st.en > 0 && !st.net && extra, JSON.stringify(st));
        await S.pg.evaluate(() => __game.netLeave()).catch(() => {}); await sleep(500);
      }
      noErr(`${phone ? 'phone' : 'desktop'} single-player`, S); await S.ctx.close();
    }
  } catch (e) { check('test run', false, String(e).slice(0, 300)); }
  await browser.close();
  const f = results.filter(x => !x.ok).length; console.log(`\n${results.length - f}/${results.length} passed`); process.exit(f ? 1 : 0);
})();

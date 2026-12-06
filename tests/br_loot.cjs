// Battle royale loot test: local server + desktop host + phone. Floor loot with rarity, chests, meds/shields,
// a death box with the victim's best gun that another player can loot, E to swap for a worse gun, and halved BR damage.
// Run (static server on :8765 as for run.cjs):  cd tests && node br_loot.cjs     (SHOTS=dir saves screenshots)
const { chromium } = require('playwright-core');
const { spawn } = require('child_process');
const path = require('path');
const BASE = process.env.SZ_URL || 'http://localhost:8765/index.html';
const PORT = 8796, MP = `ws://localhost:${PORT}`, SHOTS = process.env.SHOTS;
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
const tp = (pg, o, dx = 0) => pg.evaluate(([x, y, z]) => __game.teleport(x, y + 0.1, z), [o[2] + dx, o[3], o[4]]);
(async () => {
  const srv = spawn(process.execPath, [path.join(__dirname, '..', 'server', 'server.mjs')], { env: { ...process.env, PORT: String(PORT), BR_SIZE: '12', BR_DROP: '20', ZONE_FAST: '1', BOT_HITS: '0', END_PAUSE: '6' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = ''; srv.stdout.on('data', d => { log += d; }); srv.stderr.on('data', d => { log += d; });
  await sleep(600);
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/chromium', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  try {
    const A = await client(browser, { name: 'Alpha' });
    await A.pg.evaluate(() => __game.netStart('obr'));
    let ok = await until(A.pg, () => __game.net.ready && __game.br.on, null, 90000);
    const L = await A.pg.evaluate(() => __game.brLoot());
    const by = k => L.filter(x => x[6] === k), guns = by('gun'), rar = [0, 1, 2, 3, 4].map(r => guns.filter(x => x[7] === r).length);
    check('loot: 46 chests + 400 floor items (guns, meds, shields)', ok && by('chest').length === 46 && guns.length > 150 && by('med').length > 60 && by('armor').length > 60, JSON.stringify({ chest: by('chest').length, gun: guns.length, med: by('med').length, shield: by('armor').length }));
    check('floor guns come in all 5 rarities, common most', rar.every(n => n > 0) && rar[0] > rar[4], JSON.stringify(rar));
    check('chests hold rare or better guns', by('chest').every(x => x[7] >= 2), JSON.stringify(by('chest').slice(0, 3)));
    const B = await client(browser, { phone: true, name: 'Bravo' });
    await B.pg.evaluate(() => __game.netStart('obr'));
    ok = await until(B.pg, () => __game.net.ready && __game.br.on, null, 90000);
    const LB = await B.pg.evaluate(() => __game.brLoot());
    check('phone has the same loot list (kinds and rarity)', ok && JSON.stringify(LB.map(x => [x[1], x[6], x[7]])) === JSON.stringify(L.map(x => [x[1], x[6], x[7]])), `${LB.length} vs ${L.length}`);
    // desktop opens a chest: gun of the chest's rarity + 25 shield
    const ch = by('chest').find(x => x[3] < 1) || by('chest')[0]; await tp(A.pg, ch, 1.3);   // chests are solid: stand next to it
    await sleep(1000); const c0 = await A.pg.evaluate(() => ({ ar: __game.br.ar, pr: document.getElementById('promptt').textContent }));
    check('a chest does not open by itself, the prompt says PRESS E · OPEN CHEST', c0.ar === 0 && /OPEN CHEST/.test(c0.pr), JSON.stringify(c0));
    await A.pg.keyboard.down('KeyE'); await sleep(300); await A.pg.keyboard.up('KeyE');
    ok = await until(A.pg, w => __game.br.slots[0] === w && __game.br.ar >= 25, ch[1], 8000);
    const a1 = await A.pg.evaluate(() => ({ slots: __game.br.slots, ar: __game.br.ar, rr: __game.brRar() }));
    check('E opens the chest: its rare+ gun goes to slot 1 and +25 shield', ok && a1.rr === ch[7], JSON.stringify(a1));
    await sleep(600); await shot(A.pg, 'loot_desk_chest');
    // the blue bar under health shows the shield (ar / 50) and drains when a hit takes shield (server 'dmg' carries the new ar)
    const barW = pg => pg.evaluate(() => { const b = document.getElementById('shb'), i = b.firstElementChild; return { ar: __game.br.ar, w: Math.round(i.getBoundingClientRect().width / b.getBoundingClientRect().width * 100), vis: getComputedStyle(b).display !== 'none' }; });
    const sb1 = await barW(A.pg);
    check('shield bar fills under health after the chest', sb1.vis && sb1.ar > 0 && Math.abs(sb1.w - sb1.ar / 50 * 100) <= 3, JSON.stringify(sb1));
    await A.pg.evaluate(() => { const N = __game.NET; N.handler({ t: 'dmg', s: 0, v: N.me, d: 4, hp: Math.round(__game.player.hp) - 4, hd: false, z: 0, ar: __game.br.ar - 10 }); });
    await sleep(400); const sb2 = await barW(A.pg);
    check('shield bar drains as the shield takes damage', sb2.ar === sb1.ar - 10 && sb2.w < sb1.w && Math.abs(sb2.w - sb2.ar / 50 * 100) <= 3, JSON.stringify({ sb1, sb2 }));
    // a worse floor gun is not taken automatically: E swaps it
    const worse = guns.find(x => x[7] < a1.rr && !x[5]); await tp(A.pg, worse); await sleep(1200);
    const pr = await A.pg.evaluate(() => document.getElementById('promptt').textContent);
    const kept = await A.pg.evaluate(() => __game.br.slots[0]);
    check('a worse gun is not auto-taken, the prompt offers PRESS E', kept === ch[1] && /TAKE/.test(pr), JSON.stringify({ kept, pr }));
    await A.pg.keyboard.down('KeyE'); await sleep(300); await A.pg.keyboard.up('KeyE');
    ok = await until(A.pg, w => __game.br.slots[0] === w, worse[1], 5000);
    check('E swaps to it', ok, JSON.stringify(await A.pg.evaluate(() => ({ s: __game.br.slots, rr: __game.brRar() }))));
    // phone grabs a gun, then dies outside the zone: its death box holds that gun, the desktop loots it
    const bg = guns.find(x => !x[5] && x[0] !== worse[0]); await tp(B.pg, bg); await sleep(1000);
    const ub = await B.pg.evaluate(() => { const b = document.getElementById('tuse'); return { shown: getComputedStyle(b).display !== 'none', label: b.textContent, s: __game.br.slots[0] }; });
    check('phone: no auto pickup, a TAKE button shows', ub.shown && ub.label === 'TAKE' && ub.s !== bg[1], JSON.stringify(ub));
    await B.pg.evaluate(() => { const b = document.getElementById('tuse'), r = b.getBoundingClientRect(), t = new Touch({ identifier: 77, target: b, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2 });   // a quick tap, without moving focus off the desktop page
      b.dispatchEvent(new TouchEvent('touchstart', { touches: [t], changedTouches: [t], bubbles: true, cancelable: true })); b.dispatchEvent(new TouchEvent('touchend', { touches: [], changedTouches: [t], bubbles: true, cancelable: true })); });
    ok = await until(B.pg, w => __game.br.slots[0] === w, bg[1], 6000);
    check('phone taps TAKE and picks up the floor gun', ok, JSON.stringify(await B.pg.evaluate(() => __game.br.slots)));
    await until(A.pg, () => __game.br.zone && __game.br.zone[2] < 150, null, 40000);
    const far = await A.pg.evaluate(() => { const z = __game.br.zone, a = Math.atan2(z[1] - 116, z[0] - 116) + Math.PI; return [116 + Math.cos(a) * 110, 116 + Math.sin(a) * 110]; });
    await B.pg.evaluate(([x, z]) => __game.teleport(x, 0.2, z), far);
    await A.pg.evaluate(() => { const z = __game.br.zone; __game.teleport(z[0], 0.2, z[1]); });   // the desktop waits inside the zone (it must survive to loot the box)
    ok = await until(B.pg, () => !__game.player.alive, null, 90000);
    ok = ok && await until(A.pg, w => __game.brLoot().some(x => x[6] === 'box' && x[1] === w), bg[1], 8000);   // (bots that die in the zone leave boxes too)
    const box = (await A.pg.evaluate(w => __game.brLoot().find(x => x[6] === 'box' && x[1] === w), bg[1]));
    check('a dead player leaves a death box with their best gun', ok && box && box[1] === bg[1] && box[7] === bg[7], JSON.stringify({ box, had: [bg[1], bg[7]] }));
    await tp(A.pg, box); await sleep(800);
    const bpr = await A.pg.evaluate(() => ({ pr: document.getElementById('promptt').textContent, pos: __game.player.pos.toArray().map(v => +v.toFixed(1)), alive: __game.player.alive, st: __game.drop.st, bn: __game.br.near, bp: __game.br.prompt, hp: __game.player.hp, near: __game.brLoot().filter(x => Math.hypot(x[2] - __game.player.pos.x, x[4] - __game.player.pos.z) < 3) }));
    await A.pg.keyboard.down('KeyE'); await sleep(300); await A.pg.keyboard.up('KeyE');
    ok = await until(A.pg, i => __game.brLoot().find(x => x[0] === i)?.[5], box[0], 6000);
    check('the desktop loots the death box', ok, JSON.stringify({ ...(await A.pg.evaluate(() => ({ s: __game.br.slots, hp: __game.state.hp }))), box, bpr }));
    await sleep(500); await shot(A.pg, 'loot_desk_box');
    const st = await (await fetch(`http://localhost:${PORT}/stats`)).json();
    check('server: no loot errors', !/Error/.test(log), log.split('\n').filter(l => /Error/.test(l)).slice(0, 2).join(' | '));
    for (const [n, c] of [['desktop', A], ['phone', B]]) { const e = c.pg.errors.filter(x => !/favicon|404/.test(x)); check(`${n}: no page errors`, !e.length, e.slice(0, 3).join(' | ')); }
    void st; await A.ctx.close(); await B.ctx.close();
  } catch (e) { check('test run', false, String(e).slice(0, 300)); }
  await browser.close(); srv.kill();
  console.log('--- server log ---\n' + log.split('\n').slice(-10).join('\n'));
  const f = results.filter(r => !r.ok).length; console.log(`\n${results.length - f}/${results.length} passed`); process.exit(f ? 1 : 0);
})();

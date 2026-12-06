// Party + friends (CrazyGames "Play with Friends"): ADD FRIEND / JOIN PARTY BY ID open the party screen, CREATE PARTY makes a
// private no-bots room with a code, a friend joins by typing the code, quick play never lands in a party, a dead code falls
// back to a public match with a note, the warm-up shows the code + COPY INVITE. Desktop + phone.
// Run (static server on :8765 as for run.cjs):  cd tests && node party.cjs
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
  await pg.goto(`${BASE}?test=1&nobots=1&mp=${encodeURIComponent(mp)}${phone ? '&touch=1' : ''}`);
  await pg.waitForFunction(() => window.__game?.ready && document.getElementById('lobby').classList.contains('show'), null, { timeout: 90000 });
  return { ctx, pg };
}
const warm = pg => pg.evaluate(() => __game.warm);
const until = (pg, fn, arg, ms = 30000) => pg.waitForFunction(fn, arg, { timeout: ms, polling: 200 }).then(() => true, () => false);
const bots = pg => pg.evaluate(() => { const n = __game.net; return { ents: n.ents, aiBots: n.aiBots, enemies: __game.state.enemies.length }; });
const N = pg => pg.evaluate(() => { const n = __game.NET; return { room: n.room, priv: !!n.priv, mode: n.mode, ready: !!n.ready, ws: !!n.ws, note: n.note || '' }; });

(async () => {
  const srv = spawn(process.execPath, [path.join(__dirname, '..', 'server', 'server.mjs')], { env: { ...process.env, PORT: String(PORT), ROUND_TIME: '60', END_PAUSE: '4' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = ''; srv.stdout.on('data', d => { log += d; }); srv.stderr.on('data', d => { log += d; });
  await sleep(600);
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/chromium', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
  try {
    // 1. lobby buttons open the party screen (no more COMING SOON)
    const A = await client(browser, { name: 'Alpha' });
    await A.pg.click('#lobby .lbFr');
    check('ADD FRIEND opens the party screen', await A.pg.isVisible('#partyMenu .pmCreate') && !(await A.pg.evaluate(() => document.getElementById('soonToast'))));
    check('friends box explains CrazyGames account (no SDK here)', await until(A.pg, () => /CrazyGames/.test(document.querySelector('#partyMenu .pmFr')?.textContent || '') && !/Loading/.test(document.querySelector('#partyMenu .pmFr').textContent), null, 5000));
    await A.pg.click('#partyMenu [data-act=back]');
    check('BACK closes it', !(await A.pg.isVisible('#partyMenu')));
    await A.pg.click('#lParty');
    check('JOIN PARTY BY ID opens it with the code box focused', await until(A.pg, () => document.activeElement?.classList.contains('pmCode'), null, 3000));
    await A.pg.click('#partyMenu [data-act=back]');

    // 2. CREATE PARTY: private room, warm-up shows the code + COPY INVITE
    await A.pg.click('#lobby .lbFr'); await A.pg.click('#partyMenu .pmCreate');
    let ok = await until(A.pg, () => __game.warm.on && __game.warm.status === 'wait' && __game.NET.room, null, 30000);
    const a = await N(A.pg);
    check('CREATE PARTY: private room, waiting in the warm-up', ok && a.priv && a.room, JSON.stringify(a));
    const code = (a.room || '').toUpperCase();
    check('warm-up shows PARTY CODE + COPY INVITE', await until(A.pg, c => (document.querySelector('#warmBox .wC')?.textContent || '') === 'PARTY CODE ' + c && getComputedStyle(document.querySelector('#warmBox .wI')).display !== 'none', code, 5000));
    check('party screen closed, lobby hidden', !(await A.pg.isVisible('#partyMenu')) && !(await A.pg.isVisible('#lobby')));

    // 3. quick play never lands in the party
    const Q = await client(browser, { phone: true, name: 'Quinn' });
    await Q.pg.evaluate(() => __game.netNb('tdm'));
    await until(Q.pg, () => __game.warm.on && __game.warm.status === 'wait' && __game.NET.room, null, 30000);
    const q = await N(Q.pg);
    check('quick play gets its own public room, not the party', q.room && q.room !== a.room && !q.priv, JSON.stringify(q));
    check('phone: COPY INVITE is on top (not under the touch controls)', await Q.pg.evaluate(() => { const r = document.querySelector('#warmBox .wI').getBoundingClientRect(); return !!document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest('.wI'); }));
    check('public warm-up shows a ROOM CODE', await until(Q.pg, () => /^ROOM CODE /.test(document.querySelector('#warmBox .wC')?.textContent || ''), null, 5000));
    await Q.ctx.close();

    // 4. a friend (phone) types the code: same room, the match starts
    const B = await client(browser, { phone: true, name: 'Bravo' });
    await B.pg.click('#lFriends');
    await B.pg.fill('#partyMenu .pmCode', code.toLowerCase().slice(0, 2) + code.slice(2));   // any case
    await B.pg.click('#partyMenu .pmJoinB');
    ok = await until(B.pg, () => __game.NET.ready && __game.state.running && !__game.warm.on, null, 40000) && await until(A.pg, () => __game.NET.ready && __game.state.running && !__game.warm.on, null, 40000);
    const b = await N(B.pg);
    check('JOIN by code (phone): same private room, match starts for both', ok && b.room === a.room && b.priv, JSON.stringify({ a: a.room, b }));
    check('no page errors (party)', !A.pg.errors.length && !B.pg.errors.length, A.pg.errors.concat(B.pg.errors).slice(0, 3).join(' | '));
    await A.ctx.close(); await B.ctx.close();

    // 5. a dead code: public match + a note, never stuck
    const C = await client(browser, { name: 'Charlie' });
    await C.pg.click('#lParty'); await C.pg.fill('#partyMenu .pmCode', 'zzzz9'); await C.pg.press('#partyMenu .pmCode', 'Enter');
    ok = await until(C.pg, () => __game.NET.room && (__game.warm.status === 'wait' || __game.NET.ready), null, 30000);
    const c = await N(C.pg);
    check('unknown code: joins a public room and says the party is not available', ok && !c.priv && /PARTY NOT AVAILABLE/.test(c.note), JSON.stringify(c));
    check('no page errors (dead code)', !C.pg.errors.length, C.pg.errors.slice(0, 3).join(' | '));
    await C.ctx.close();
  } catch (e) { check('test ran', false, String(e && e.stack || e)); }
  await browser.close(); srv.kill();
  const f = results.filter(r => !r.ok).length;
  console.log(`\n${results.length - f}/${results.length} passed`); if (f) { console.log(log.split('\n').slice(-25).join('\n')); }
  process.exit(f ? 1 : 0);
})();

// End of a match: a "NEXT MATCH / NEXT ROUND IN n" notice with CANCEL (back to the lobby) instead of starting the next match at once.
// Run (static server on :8765 as for run.cjs):  cd tests && node next_match.cjs     (SHOTS=<dir> saves screenshots)
const { chromium } = require('playwright-core');
const { spawn } = require('child_process');
const path = require('path');
const BASE = process.env.SZ_URL || 'http://localhost:8765/index.html';
const PORT = 8793, MP = `ws://localhost:${PORT}`;
const results = [];
const check = (name, ok, info = '') => { results.push({ name, ok }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info ? '  [' + info + ']' : ''}`); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function client(browser, { phone = false, name, mp = MP } = {}) {
  const ctx = await browser.newContext(phone ? { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 } : { viewport: { width: 1280, height: 720 } });
  await ctx.addInitScript(n => {
    if (sessionStorage.getItem('seeded')) return; sessionStorage.setItem('seeded', '1');
    localStorage.clear(); localStorage.setItem('sz_onboard_done', '1'); localStorage.setItem('sz_tutorial_done', '1'); localStorage.setItem('sz_name', JSON.stringify(n)); localStorage.setItem('sz_dm_played', '3');
    localStorage.setItem('sz_login', JSON.stringify({ last: new Date().toISOString().slice(0, 10), day: 1 }));
    localStorage.setItem('sz_settings', JSON.stringify({ quality: 'low', qMigrated: 1 }));
  }, name);
  const pg = await ctx.newPage(); pg.errors = [];
  pg.on('pageerror', e => pg.errors.push(String(e))); pg.on('console', m => { if (m.type() === 'error' && !/AudioContext|WebSocket|ERR_|Failed to load resource/.test(m.text())) pg.errors.push(m.text()); });
  await pg.goto(`${BASE}?test=1&mp=${encodeURIComponent(mp)}${phone ? '&touch=1' : ''}`);
  await pg.waitForFunction(() => window.__game?.ready && document.getElementById('lobby').classList.contains('show'), null, { timeout: 90000 });
  await pg.evaluate(() => { __game.RC.mmWait = 3; __game.RC.testNext = 1; __game.RC.nextMatchWait = 6; });
  return { ctx, pg };
}
const until = (pg, fn, arg, ms = 30000) => pg.waitForFunction(fn, arg, { timeout: ms, polling: 200 }).then(() => true, () => false);
const bar = pg => pg.evaluate(() => { const el = document.getElementById('nextBar'); if (!el) return null; const r = el.getBoundingClientRect(), x = el.querySelector('.nbX').getBoundingClientRect(); return { vis: getComputedStyle(el).display !== 'none' && r.width > 0, txt: el.textContent, inView: r.top >= 0 && r.bottom <= innerHeight && x.right <= innerWidth && x.width > 30 }; });
const noErr = (n, c) => { const e = c.pg.errors.filter(x => !/favicon|404/.test(x)); check(`${n}: no page errors`, !e.length, e.slice(0, 3).join(' | ')); };

(async () => {
  const srv = spawn(process.execPath, [path.join(__dirname, '..', 'server', 'server.mjs')], { env: { ...process.env, PORT: String(PORT), ROUND_TIME: '50', END_PAUSE: '12', BOT_HITS: '0' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = ''; srv.stdout.on('data', d => { log += d; }); srv.stderr.on('data', d => { log += d; });
  await sleep(600);
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/opt/pw-browsers/chromium', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  try {
    for (const phone of (process.env.ONLY_ONLINE ? [] : [false, true])) {
      const dev = phone ? 'phone' : 'desktop';
      // 1. bots match ends: notice, then CANCEL -> lobby, nothing starts
      const A = await client(browser, { phone, name: 'Solo' + dev });
      await A.pg.evaluate(() => __game.play('tdm'));
      let ok = await until(A.pg, () => __game.state.running && !__game.NET.on, null, 40000);
      await A.pg.evaluate(() => { __game.timeout(); });
      ok = ok && await until(A.pg, () => document.getElementById('end').classList.contains('show'), null, 15000);
      await sleep(600);
      let b = await bar(A.pg);
      check(`${dev} bots match end: NEXT MATCH notice with CANCEL, on screen`, ok && b?.vis && /NEXT MATCH IN \d/.test(b.txt) && /CANCEL/.test(b.txt) && b.inView, JSON.stringify(b));
      check(`${dev}: no search started yet`, await A.pg.evaluate(() => !__game.NET.ws && !/FINDING/.test(document.getElementById('dmLoad')?.textContent || '')));
      if (process.env.SHOTS) await A.pg.screenshot({ path: `${process.env.SHOTS}/next_${dev}.png` });
      await A.pg.click('#nextBar .nbX');
      await sleep(8000);
      check(`${dev} CANCEL: back in the lobby, no next match, no search`, await A.pg.evaluate(() => document.getElementById('lobby').classList.contains('show') && !__game.state.running && !__game.NET.ws && getComputedStyle(document.getElementById('nextBar')).display === 'none'));
      // 2. no cancel: after the countdown the next match starts (search first)
      await A.pg.evaluate(() => __game.play('dm'));
      ok = await until(A.pg, () => __game.state.running && !__game.NET.on, null, 40000);
      await A.pg.evaluate(() => { __game.timeout(); });
      ok = ok && await until(A.pg, () => document.getElementById('end').classList.contains('show'), null, 15000);
      ok = ok && await until(A.pg, () => /FINDING/.test(document.getElementById('dmLoad')?.textContent || '') || (__game.state.running && !document.getElementById('end').classList.contains('show')), null, 20000);
      check(`${dev} no cancel: after the countdown it searches and starts the next match`, ok && await until(A.pg, () => __game.state.running, null, 30000));
      noErr(dev + ' solo', A); await A.ctx.close();
    }
    // 3. online round end: NEXT ROUND notice; one player cancels (lobby, leaves the room), the other plays on
    const P1 = await client(browser, { name: 'One' }), P2 = await client(browser, { phone: true, name: 'Two' });
    await P1.pg.evaluate(() => { __game.RC.mmWait = 10; __game.play('dm'); }); await P2.pg.evaluate(() => { __game.RC.mmWait = 10; }); await sleep(1000); await P2.pg.evaluate(() => __game.play('dm'));
    let ok = await until(P1.pg, () => __game.net.ready && __game.state.running, null, 40000) && await until(P2.pg, () => __game.net.ready && __game.state.running, null, 40000);
    check('online: both players in the same FFA room', ok, JSON.stringify([await P1.pg.evaluate(() => [__game.net, document.getElementById('dmLoad')?.textContent]), await P2.pg.evaluate(() => [__game.net.on, __game.net.room, __game.state.running])]));
    ok = await until(P2.pg, () => document.getElementById('end').classList.contains('show'), null, 60000);
    await sleep(600);
    const b2 = await bar(P2.pg);
    check('online round end: NEXT ROUND notice with CANCEL on the phone', ok && b2?.vis && /NEXT ROUND IN \d/.test(b2.txt) && b2.inView, JSON.stringify(b2));
    if (process.env.SHOTS) await P2.pg.screenshot({ path: `${process.env.SHOTS}/next_online_phone.png` });
    await P2.pg.click('#nextBar .nbX');
    await sleep(1500);
    check('online CANCEL: phone back in the lobby, left the room', await P2.pg.evaluate(() => document.getElementById('lobby').classList.contains('show') && !__game.NET.ws));
    ok = await until(P1.pg, () => __game.state.running && __game.net.ready && !document.getElementById('end').classList.contains('show'), null, 30000);
    check('online: the other player gets the next round', ok);
    noErr('online desktop', P1); noErr('online phone', P2);
    await P1.ctx.close(); await P2.ctx.close();
  } catch (e) { check('test run', false, String(e).slice(0, 300)); }
  await browser.close(); srv.kill(); if (process.env.LOG) console.log(log);
  const f = results.filter(r => !r.ok).length; console.log(`\n${results.length - f}/${results.length} passed`); process.exit(f ? 1 : 0);
})();

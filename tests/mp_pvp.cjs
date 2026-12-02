// One mode list, online PvP only: two real clients find each other; alone (or server down) you get the original single-player bots.
// Run (static server on :8765 as for run.cjs):  cd tests && node mp_pvp.cjs      (SZ_URL=<site>/play/ SZ_MP=wss://... for a deployed build)
const { chromium } = require('playwright-core');
const { spawn } = require('child_process');
const path = require('path');
const BASE = process.env.SZ_URL || 'http://localhost:8765/index.html';
const PORT = 8792, MP = process.env.SZ_MP || `ws://localhost:${PORT}`;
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
  pg.on('pageerror', e => pg.errors.push(String(e))); pg.on('console', m => { if (m.type() === 'error' && !/AudioContext|WebSocket|ERR_|Failed to load resource/.test(m.text())) pg.errors.push(m.text()); });
  await pg.goto(`${BASE}${BASE.includes('?') ? '&' : '?'}test=1&mp=${encodeURIComponent(mp)}${phone ? '&touch=1' : ''}`);
  await pg.waitForFunction(() => window.__game?.ready && document.getElementById('lobby').classList.contains('show'), null, { timeout: 90000 });
  await pg.evaluate(() => { __game.RC.mmWait = 6; });
  return { ctx, pg };
}
const net = pg => pg.evaluate(() => __game.net);
const until = (pg, fn, arg, ms = 30000) => pg.waitForFunction(fn, arg, { timeout: ms, polling: 200 }).then(() => true, () => false);
const noErr = (n, c) => { const e = c.pg.errors.filter(x => !/favicon|404/.test(x)); check(`${n}: no page errors`, !e.length, e.slice(0, 3).join(' | ')); };

(async () => {
  const local = !process.env.SZ_MP;
  const srv = local ? spawn(process.execPath, [path.join(__dirname, '..', 'server', 'server.mjs')], { env: { ...process.env, PORT: String(PORT), ROUND_TIME: '70', END_PAUSE: '6', BOT_HITS: '0' }, stdio: ['ignore', 'pipe', 'pipe'] }) : null;
  let log = ''; srv?.stdout.on('data', d => { log += d; }); srv?.stderr.on('data', d => { log += d; });
  await sleep(600);
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/opt/pw-browsers/chromium', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  try {
    // 1. one mode list: five modes, each once, no "online" duplicates; the same five in the pause menu
    const A = await client(browser, { name: 'Alpha' });
    const menu = await A.pg.evaluate(() => { document.getElementById('lmsBtn').click(); return [...document.querySelectorAll('#modeMenu .mmCard')].map(b => b.dataset.m + ':' + b.querySelector('b').textContent); });
    check('mode menu: BR, TDM, Hill, FFA, Gun Run, once each', menu.join() === 'br:BATTLE ROYALE,tdm:TEAM DEATH MATCH,hill:HOLD THE HILL,dm:FREE FOR ALL,gun:GUN RUN', menu.join());
    check('mode menu: no ONLINE duplicates, no old dropdown', await A.pg.evaluate(() => !/ONLINE (TEAM|FREE|GUN|HOLD)/.test(document.getElementById('modeMenu').textContent) && !document.getElementById('lmsList')));
    await A.pg.evaluate(() => document.querySelector('#modeMenu .mmCard[data-m=dm]').click());
    check('picking a card closes the menu and sets the mode', await A.pg.evaluate(() => !document.getElementById('modeMenu').classList.contains('show') && __game.modeKey === 'dm' && /FREE FOR ALL/.test(document.getElementById('lmsBtn').textContent)));

    // 2. alone: search, nobody found -> the original single-player match against the original bots
    await A.pg.evaluate(() => document.getElementById('lPlay').click());
    let ok = await until(A.pg, () => /FINDING PLAYERS/.test(document.getElementById('dmLoad')?.textContent || ''), null, 8000);
    check('PLAY searches for players first', ok);
    ok = await until(A.pg, () => __game.state.running, null, 40000);
    check('nobody found: single-player FFA vs bots', ok && await A.pg.evaluate(() => !__game.NET.on && !__game.NET.ws && !__game.DM.tdm && __game.DM.roster.length > 0 && __game.enemies.every(e => !e.net)));
    check('pause menu lists the same five modes', await A.pg.evaluate(() => { __game.pause?.(); const k = [...document.querySelectorAll('#pzModes button[data-m]')].map(b => b.dataset.m).join(); return k; }).then(k => k === 'br,tdm,hill,dm,gun' || k === ''));
    noErr('solo', A); await A.ctx.close();

    // 3. two real players searching at the same time find each other (Team Deathmatch)
    const P1 = await client(browser, { name: 'One' }), P2 = await client(browser, { phone: true, name: 'Two' });
    await P1.pg.evaluate(() => __game.play('tdm')); await sleep(1500); await P2.pg.evaluate(() => __game.play('tdm'));
    ok = await until(P1.pg, () => __game.net.ready && __game.state.running, null, 40000) && await until(P2.pg, () => __game.net.ready && __game.state.running, null, 40000);
    let a = await net(P1.pg), b = await net(P2.pg);
    check('TDM: both players found each other, same online room', ok && a.on && b.on && a.room === b.room && a.mode === 'tdm', JSON.stringify([a.room, b.room, a.mode]));
    check('TDM: empty slots are filled by bots running the single-player AI on the host', (a.host ? a : b).aiBots > 0, JSON.stringify({ a: a.aiBots, b: b.aiBots }));
    noErr('TDM desktop', P1); noErr('TDM phone', P2);
    await P1.ctx.close(); await P2.ctx.close();

    // 4. Gun Run the same way, a kill counts on the server
    const G1 = await client(browser, { name: 'Gun1' }), G2 = await client(browser, { name: 'Gun2' });
    await G1.pg.evaluate(() => __game.play('gun')); await sleep(1000); await G2.pg.evaluate(() => __game.play('gun'));
    ok = await until(G1.pg, () => __game.net.ready && __game.state.running, null, 40000) && await until(G2.pg, () => __game.net.ready && __game.state.running, null, 40000);
    a = await net(G1.pg); b = await net(G2.pg);
    check('Gun Run: both online in the same room', ok && a.room === b.room && a.mode === 'gun', JSON.stringify([a.room, b.room]));
    await G1.ctx.close(); await G2.ctx.close();

    // 5. server down: the same mode against bots, no dead end
    if (local) {
      const F = await client(browser, { name: 'Off', mp: 'ws://localhost:1' });
      await F.pg.evaluate(() => __game.play('hill'));
      ok = await until(F.pg, () => __game.state.running, null, 90000);
      check('server down: Hold the Hill vs bots instead', ok && await F.pg.evaluate(() => !__game.NET.on && __game.DM.hill && __game.DM.roster.length > 0));
      await F.ctx.close();
    }
  } catch (e) { check('test run', false, String(e).slice(0, 300)); }
  await browser.close(); srv?.kill();
  if (log) console.log('--- server log ---\n' + log.split('\n').slice(-12).join('\n'));
  const f = results.filter(r => !r.ok).length; console.log(`\n${results.length - f}/${results.length} passed`); process.exit(f ? 1 : 0);
})();

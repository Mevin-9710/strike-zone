// Long BR session: one desktop player plays a full online BR round like a person (rides, auto-jumps, walks around)
// and we log every 10 s whether they are still in the match. Finds anything that throws the player out early.
// Run (static server on :8765 as for run.cjs):  cd tests && node br_long.cjs   (MINUTES=8 by default)
const { chromium } = require('playwright-core');
const { spawn } = require('child_process');
const path = require('path');
const BASE = process.env.SZ_URL || 'http://localhost:8765/index.html';
const PORT = 8797, MP = `ws://localhost:${PORT}`, MIN = Number(process.env.MINUTES || 8);
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const srv = spawn(process.execPath, [path.join(__dirname, '..', 'server', 'server.mjs')], { env: { ...process.env, PORT: String(PORT), BR_SIZE: process.env.BR_SIZE || '24' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = ''; srv.stdout.on('data', d => { log += d; }); srv.stderr.on('data', d => { log += d; });
  await sleep(600);
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/chromium', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  await ctx.addInitScript(() => {
    if (sessionStorage.getItem('seeded')) return; sessionStorage.setItem('seeded', '1');
    localStorage.clear(); localStorage.setItem('sz_onboard_done', '1'); localStorage.setItem('sz_tutorial_done', '1'); localStorage.setItem('sz_name', '"Alpha"');
    localStorage.setItem('sz_login', JSON.stringify({ last: new Date().toISOString().slice(0, 10), day: 1 }));
    localStorage.setItem('sz_settings', JSON.stringify({ quality: 'low', qMigrated: 1 }));
  });
  const pg = await ctx.newPage(); const errs = [];
  pg.on('pageerror', e => errs.push(String(e))); pg.on('console', m => { if (/error|warn/.test(m.type()) && !/AudioContext/.test(m.text())) errs.push(m.text().slice(0, 200)); });
  await pg.goto(`${BASE}?test=1&mp=${encodeURIComponent(MP)}`);
  await pg.waitForFunction(() => window.__game?.ready && document.getElementById('lobby').classList.contains('show'), null, { timeout: 90000 });
  await pg.evaluate(() => __game.netStart('obr'));
  await pg.waitForFunction(() => __game.NET.ready && __game.br.on, null, { timeout: 90000, polling: 200 });
  const t0 = Date.now(); let out = false;
  while (Date.now() - t0 < MIN * 60000) {
    const s = await pg.evaluate(() => ({ lobby: document.getElementById('lobby').classList.contains('show'), end: document.querySelector('#end.show, #endScreen.show') ? 1 : 0, on: __game.NET.on, ready: __game.NET.ready, alive: __game.player.alive, hp: Math.round(__game.state.hp), drop: __game.drop.st, br: __game.br.alive, zone: __game.br.zone && __game.br.zone.map(v => Math.round(v)), pos: __game.player.pos.toArray().map(v => Math.round(v)), ann: document.getElementById('announce')?.textContent?.slice(0, 80) }));
    console.log(((Date.now() - t0) / 1000 | 0) + 's', JSON.stringify(s));
    if (s.lobby && !out) { out = true; console.log('>>> back in the lobby'); }
    if (out) break;
    // move around like a player: walk toward the zone centre in bursts
    if (s.alive && !s.drop && s.zone) await pg.evaluate(([zx, zz]) => { const p = __game.player; p.yaw = Math.atan2(-(zx - p.pos.x), -(zz - p.pos.z)); }, [s.zone[0], s.zone[1]]).catch(() => {});
    await pg.keyboard.down('KeyW'); await sleep(4000); await pg.keyboard.up('KeyW'); await sleep(6000);
  }
  console.log('errors:', errs.slice(0, 10));
  console.log('--- server log ---\n' + log.split('\n').slice(-40).join('\n'));
  await browser.close(); srv.kill(); process.exit(0);
})();

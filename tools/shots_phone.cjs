// Phone UI sweep (Dec 5): every main screen at small landscape phone sizes + upright -> media/raw/ui/phone_<vp>_<screen>.png
// usage: node tools/shots_phone.cjs [base url]   (server: python3 tools/serve.py)
const { chromium } = require('../tests/node_modules/playwright-core');
const fs = require('fs'); fs.mkdirSync('media/raw/ui', { recursive: true });
const BASE = process.argv[2] || 'http://localhost:8765/';
const VP = process.env.DESK ? [['d907', 907, 510]] : [['se', 667, 375], ['a360', 740, 360], ['ip14', 844, 390], ['up', 390, 844]];   // DESK=1: CrazyGames' smallest desktop iframe
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  for (const [n, w, h] of VP) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, hasTouch: !process.env.DESK, isMobile: !process.env.DESK, deviceScaleFactor: 1 }); const pg = await ctx.newPage();
    pg.on('pageerror', e => console.log('ERR', n, e.message));
    await ctx.addInitScript(() => { localStorage.setItem('sz_progress', '3'); localStorage.setItem('sz_tutorial_done', '1'); localStorage.setItem('sz_onboard_done', '1'); localStorage.setItem('sz_dm_played', '9'); localStorage.setItem('sz_mode', '"dm"'); localStorage.setItem('sz_settings', JSON.stringify({ quality: 'low', qMigrated: 1 })); });
    await pg.goto(BASE + (process.env.DESK ? '?test=1' : '?test=1&touch=1')); await pg.waitForFunction(() => window.__game?.ready, null, { timeout: 120000 });
    const shot = async s => { await pg.waitForTimeout(500); await pg.screenshot({ path: `media/raw/ui/${process.env.DESK ? 'desk' : 'phone'}_${n}_${s}.png`, timeout: 120000 }); };
    await pg.evaluate(() => __game.openLobby()); await shot('lobby');
    if (n === 'up') { await ctx.close(); continue; }
    await pg.evaluate(() => document.getElementById('lmsBtn')?.click()); await shot('modes'); await pg.evaluate(() => document.querySelector('#modeMenu [data-act=back]')?.click());
    await pg.evaluate(() => document.getElementById('lSettings')?.click()); await shot('settings'); await pg.evaluate(() => { document.getElementById('settings')?.classList.remove('show'); __game.openLobby(); });
    await pg.evaluate(() => { const g = __game; g.start(0, { mode: 'dm' }); g.step(2); g.addKills(7); const e = g.enemies.find(x => x.alive); if (e) { g.teleport(e.pos.x + 4, e.pos.y, e.pos.z + 4); g.lookAt(e.pos.x, e.pos.y + 1.3, e.pos.z); } g.step(0.2); g.render(); }); await shot('hud');
    await pg.evaluate(() => { const g = __game; g.ui?.board?.(true); g.render(); }); await shot('board'); await pg.evaluate(() => __game.ui?.board?.(false));
    await pg.evaluate(() => { const g = __game; for (let i = 0; i < 6 && g.player.hp > 0; i++) { g.damage(30); g.step(0.1); } g.step(0.6); g.render(); }); await shot('death');
    await pg.evaluate(() => { const g = __game; g.step(4); g.ui?.pause?.(); g.render(); }); await shot('pause');
    await pg.evaluate(() => { const g = __game; document.getElementById('resume')?.click(); g.timeout(); g.step(0.2); }); await pg.waitForTimeout(1500); await shot('end');
    await ctx.close();
  }
  await b.close();
})();

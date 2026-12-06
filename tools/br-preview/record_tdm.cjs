// Records offline TDM firefight clips (bots, offline-stepped at 30 fps) as frame folders $OUT/tdm_<map>/ for make_video.py.
// usage: node tools/br-preview/record_tdm.cjs [maps=lantern,neon,sandkeep] [secs=4]   env W H OUT (see README.md)
const { chromium } = require(require('path').join(__dirname, '../../tests/node_modules/playwright-core'));
const fs = require('fs'), path = require('path');
const W = +process.env.W || 2560, H = +process.env.H || 1440, OUT = process.env.OUT || 'media/raw/br-preview';
const [mapsArg = 'lantern,neon,sandkeep', secsArg = '4'] = process.argv.slice(2);
const MAPS = { belltower: 0, lantern: 1, neon: 2, sandkeep: 3 };
const PRIMARY = { lantern: 'ar7_lance', neon: 'kestrel_bp', belltower: 'grinder_lmg', sandkeep: 'hailstorm_mg' };
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox', '--mute-audio'] });
  const ctx = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  await ctx.addInitScript(() => { if (sessionStorage.getItem('seed')) return; sessionStorage.setItem('seed', 1); localStorage.clear();
    Object.entries({ sz_onboard_done: '1', sz_tutorial_done: '1', sz_name: '"Ace"', sz_teams: '1', sz_br: '0', sz_gun: '0', sz_hill: '0', sz_settings: '{"quality":"high","qMigrated":1}' }).forEach(([k, v]) => localStorage.setItem(k, v)); });
  const pg = await ctx.newPage(); pg.on('pageerror', e => console.log('pageerror', String(e)));
  await pg.goto('http://localhost:8765/index.html?test=1');
  await pg.waitForFunction(() => window.__game?.ready, null, { timeout: 120000 });
  await pg.addScriptTag({ content: fs.readFileSync(path.join(__dirname, 'bot.js'), 'utf8') });
  const secs = +secsArg, FIGHTS = +process.env.FIGHTS || 2;
  for (const sc of mapsArg.split(',')) {
    const t0 = Date.now();
    await pg.evaluate(async (id) => { const m = await import('./world/dm-maps.js'); await m.loadDmMap(id); }, sc);
    const info = await pg.evaluate(([m, gun]) => { const g = __game; g.start(0, { mode: 'dm', dmMap: m, primary: gun }); g.auto?.();
      document.querySelectorAll('.toast,#hint,#ctlCard,#coach,.coach,#gate,#clickGate').forEach((n) => n.style.display = 'none');
      Object.assign(window.__bot, { on: true, t: 0 });
      for (let i = 0; i < 40; i++) { g.player.hp = 100; window.__botTick(0.2); g.step(0.2, 30); }   // let both teams spread out and meet
      return { enemies: g.enemies.length }; }, [MAPS[sc], PRIMARY[sc]]);
    for (let k = 1; k <= FIGHTS; k++) {
    // a cut: jump 9-15 m from a red in clear sight (no smokes / flashes from reds, so the fight stays readable)
    const e = await pg.evaluate(() => { const g = __game; for (const o of g.enemies) o.abCD = 1e9; g.player.hp = 100;
      let e = null; for (let j = 0; j < 8 && !e; j++) { e = window.__engage(9, 15); if (!e) for (let i = 0; i < 10; i++) { window.__botTick(0.1); g.step(0.1, 30); } }
      document.querySelectorAll('.toast,#hint,#ctlCard,#coach,.coach').forEach((n) => n.style.display = 'none');
      for (let i = 0; i < 3; i++) { window.__botTick(1 / 30); g.step(1 / 30, 30); } return e; });
    const dir = path.join(OUT, 'tdm_' + sc + k); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
    const n = Math.round(secs * 30);
    for (let i = 0; i < n; i++) { await pg.evaluate(() => { const g = __game; g.player.hp = Math.max(g.player.hp, 70); window.__botTick(1 / 30); g.step(1 / 30, 30); });
      await pg.screenshot({ path: path.join(dir, String(i).padStart(5, '0') + '.jpg'), type: 'jpeg', quality: 93 }); }
    console.log('tdm', sc, k, JSON.stringify(e), n, 'frames', ((Date.now() - t0) / 1000).toFixed(0), 's', JSON.stringify(info), JSON.stringify(await pg.evaluate(() => ({ kills: __game.state.kills, hp: __game.player.hp }))));
    }
    await pg.evaluate(() => { window.__bot.on = false; __game.mouse('l', false); for (const k of ['KeyW', 'KeyA', 'KeyD']) __game.key(k, false); });
  }
  await b.close();
})();

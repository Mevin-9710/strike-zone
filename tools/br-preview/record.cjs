// Records the Blastline BR preview clips as frame folders in $OUT/<clip>/ (30 fps game time, any real speed). See README.md.
const L = require('./lib.cjs'); const fs = require('fs'), path = require('path');
const W = +process.env.W || 2560, H = +process.env.H || 1440, OUT = process.env.OUT || 'media/raw/br-preview', LO = { width: 480, height: 270 };
const FT = 1000 / 30;
(async () => {
  const S = L.server({ BR_SIZE: process.env.BR_SIZE || '30', BR_DROP: '4' }); await L.sleep(800);
  const b = await L.browser(); const { pg } = await L.page(b, W, H, 'Ace');
  await pg.evaluate(() => { localStorage.setItem('sz_profile', JSON.stringify(Object.assign(JSON.parse(localStorage.getItem('sz_profile') || '{}'), { xp: 7 * 800 + 420, coins: 1850, claimed: 7 }))); });
  await pg.reload(); await pg.waitForFunction(() => window.__game?.ready && document.getElementById('lobby').classList.contains('show'), null, { timeout: 120000 });
  await pg.addScriptTag({ content: fs.readFileSync(path.join(__dirname, 'bot.js'), 'utf8') });
  await pg.waitForTimeout(2500);
  const cdp = await pg.context().newCDPSession(pg); await cdp.send('Animation.enable');
  await pg.clock.install(); await pg.clock.pauseAt(Date.now() + 1500); await S.manual();
  let gt = 0;
  const step = async (ms) => { await pg.evaluate(dt => window.__botTick(dt), ms / 1000); await pg.clock.runFor(ms); await S.adv(ms); gt += ms; await L.sleep(8); };
  const st = () => pg.evaluate(() => { const g = __game, d = g.drop; return { r: g.state.running, st: d.st, el: d.el, open: d.open, agl: d.agl, alive: g.player.alive, hp: g.player.hp, kills: g.state.kills ?? null }; });
  // record n frames into OUT/name, real-time paced at P ms per frame so CSS (slowed to match) stays in step
  const P = +process.env.P || 1400; await cdp.send('Animation.setPlaybackRate', { playbackRate: FT / P });
  const rec = async (name, secs, each = null) => {
    if ((process.env.SKIP || '').split(',').includes(name)) { await pg.setViewportSize(LO); for (let i = 0; i < Math.round(secs * 30); i++) { if (each) await each(i); await step(FT); } await pg.setViewportSize({ width: W, height: H }); console.log('skipped', name); return; }
    const dir = path.join(OUT, name); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
    const n = Math.round(secs * 30), t0 = Date.now();
    for (let i = 0; i < n; i++) {
      const t = Date.now(); if (each) await each(i);
      await step(FT); await pg.screenshot({ path: path.join(dir, String(i).padStart(5, '0') + '.jpg'), type: 'jpeg', quality: 93 });
      const left = P - (Date.now() - t); if (left > 0) await L.sleep(left); else if (i % 30 === 0) console.log('  slow frame', Date.now() - t);
    }
    console.log('rec', name, n, 'frames', ((Date.now() - t0) / 1000).toFixed(0), 's', JSON.stringify(await st()));
  };
  const fast = async (cond, max = 120, ms = 100) => { await pg.setViewportSize(LO); for (let i = 0; i < max * 1000 / ms; i++) { if (await cond(await st())) break; await step(ms); } await pg.setViewportSize({ width: W, height: H }); await step(FT); await step(FT); };
  // 1) home screen: idle, open SELECT MODE, pick BATTLE ROYALE, press PLAY
  await rec('lobby', 4.2, async (i) => {
    if (i === 30) await pg.evaluate(() => document.getElementById('lmsBtn').click());
    if (i === 70) { const ok = await pg.evaluate(() => { const c = [...document.querySelectorAll('*')].filter(e => e.offsetParent && /^BATTLE ROYALE/.test(e.textContent.trim()) && e.children.length < 8).sort((a, b) => a.textContent.length - b.textContent.length)[0]; const card = c?.closest('button,[role=button],.mCard,.b2-mode,div'); (card || c)?.click(); return !!c; }); console.log('br card', ok); }
    if (i === 105) await pg.evaluate(() => document.getElementById('lPlay').click());
  });
  await pg.screenshot({ path: OUT + '/after_lobby.jpg' });
  // 2) ride: wait for the ship, record the doors opening, jump, early fall
  await fast(s => s.r && s.st === 'ride' && s.el > s.open - 1.6, 120);
  await rec('ride', 4.5, async (i) => {
    if (i === 60) await pg.keyboard.down('Space'); if (i === 64) await pg.keyboard.up('Space');
    if (i === 64) await pg.keyboard.down('KeyW');
  });
  // 3) skydive down to the glider and the landing
  await fast(s => s.st === 'glide' || (s.st === 'fall' && s.agl < 48), 60);
  await rec('glide', 4.0);
  await fast(s => s.st === '' , 40);
  await pg.keyboard.up('KeyW');
  // loot: the best gun and some armor near the landing spot (teleport = a cut)
  const grab = async (kind) => {
    const o = await pg.evaluate((kind) => { const P = __game.player.pos; const L = __game.brLoot().filter(x => !x[5] && (kind === 'gun' ? x[6] === 'gun' && ['ar7_lance','kestrel_bp','grinder_lmg','hailstorm_mg'].includes(x[1]) : x[6] === kind) && Math.hypot(x[2] - P.x, x[4] - P.z) < 120);
      L.sort((a, b) => (b[7] - a[7]) * 50 + Math.hypot(a[2] - P.x, a[4] - P.z) - Math.hypot(b[2] - P.x, b[4] - P.z)); const o = L[0]; if (o) __game.teleport(o[2], o[3] + 0.1, o[4]); return o; }, kind);
    if (!o) return console.log('no', kind);
    for (let i = 0; i < 4; i++) await step(FT); await pg.keyboard.down('KeyE'); for (let i = 0; i < 10; i++) await step(FT); await pg.keyboard.up('KeyE'); for (let i = 0; i < 10; i++) await step(FT);
    console.log('grab', kind, JSON.stringify(o), JSON.stringify(await pg.evaluate(() => ({ slots: __game.br.slots, ar: __game.br.ar }))));
  };
  await pg.setViewportSize(LO); await grab('gun'); await grab('armor'); await pg.setViewportSize({ width: W, height: H });
  // 4) fights: jump next to a grounded foe, the camera bot takes it
  await pg.evaluate(() => { window.__bot.on = true; });
  for (let k = 1; k <= Number(process.env.FIGHTS || 3); k++) {
    let e = null; for (let j = 0; j < 10 && !e; j++) { e = await pg.evaluate(() => window.__engage()); if (!e) await fast(() => false, 2); }
    console.log('engage', k, JSON.stringify(e));
    await step(FT); await rec('fight' + k, +process.env.FSEC || 3.0);
    const s = await st(); if (!s.alive) { console.log('dead after fight', k); break; }
  }
  await b.close(); S.srv.kill(); console.log('done game time', (gt / 1000).toFixed(1));
})();

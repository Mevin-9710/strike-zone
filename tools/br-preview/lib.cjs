const { chromium } = require(require('path').join(__dirname, '../../tests/node_modules/playwright-core'));
const { spawn } = require('child_process');
const sleep = ms => new Promise(r => setTimeout(r, ms));
exports.sleep = sleep;
exports.server = (env = {}) => {
  const srv = spawn(process.execPath, ['--import', require('path').join(__dirname, 'vclock.mjs'), require('path').join(__dirname, '../../server/server.mjs')], { env: { ...process.env, PORT: '8795', ...env }, stdio: ['pipe', 'pipe', 'pipe'] });
  let wait = null, log = '';
  srv.stdout.on('data', d => { const s = String(d); log += s; if (s.includes('@@vc') && wait) { const w = wait; wait = null; w(); } });
  srv.stderr.on('data', d => { log += d; });
  const cmd = c => new Promise(r => { wait = r; srv.stdin.write(c + '\n'); });
  return { srv, cmd, manual: () => cmd('manual'), adv: ms => cmd('adv ' + ms), log: () => log };
};
exports.browser = () => chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox', '--autoplay-policy=no-user-gesture-required', '--mute-audio'] });
exports.page = async (b, W, H, name = 'Ace') => {
  const ctx = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  await ctx.addInitScript((n) => { if (sessionStorage.getItem('seed')) return; sessionStorage.setItem('seed', 1); localStorage.clear();
    Object.entries({ sz_onboard_done: '1', sz_tutorial_done: '1', sz_name: JSON.stringify(n), sz_login: JSON.stringify({ last: new Date().toISOString().slice(0, 10), day: 1 }), sz_settings: '{"quality":"high","qMigrated":1}' }).forEach(([k, v]) => localStorage.setItem(k, v)); }, name);
  const pg = await ctx.newPage(); pg.on('pageerror', e => console.log('pageerror', String(e)));
  await pg.goto('http://localhost:8765/index.html?test=1&mp=' + encodeURIComponent('ws://localhost:8795'));
  await pg.waitForFunction(() => window.__game?.ready && document.getElementById('lobby').classList.contains('show'), null, { timeout: 120000 });
  return { ctx, pg };
};

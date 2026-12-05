// Fast boot of the CrazyGames (no-bots) build, Dec 5: the dist build boots straight into the warm-up with only the guns + the
// warm-up arena, the characters stream in behind it, and a 2nd player still starts a real match (kill target scaled to 2 players).
// Run:  MP_URL=ws://localhost:8792 bash tools/build_dist.sh && cd tests && node fast_boot.cjs   (rebuild dist without MP_URL after)
const { chromium } = require('playwright-core');
const { spawn } = require('child_process');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..', 'dist'), PORT = 8792, WEB = 8793;
const results = []; const check = (n, ok, info = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${info ? '  [' + info + ']' : ''}`); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const FAKE = `(() => { const T = window.__lb = { stop: 0, gs: 0 };
  const game = new Proxy({ loadingStart() {}, loadingStop() { T.stop ||= performance.now(); }, gameplayStart() { T.gs ||= performance.now(); }, gameplayStop() {}, settings: {} }, { get: (o, k) => k in o ? o[k] : /^is/.test(k) ? false : (() => undefined) });
  const any = new Proxy({}, { get: () => (() => Promise.resolve(null)) }), d = new Map();
  Object.defineProperty(window, 'CrazyGames', { writable: false, value: { SDK: { init: () => Promise.resolve(), game, ad: any, banner: any, user: { getUser: () => Promise.resolve(null) }, data: { getItem: k => d.has(k) ? d.get(k) : null, setItem: (k, v) => d.set(k, v), removeItem: k => d.delete(k) } } } }); })();`;
(async () => {
  if (!fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8').includes(`ws://localhost:${PORT}`)) { console.log(`FAIL  dist is not built for ws://localhost:${PORT} (see header)`); process.exit(1); }
  const web = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': ({ '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' })[path.extname(f)] || 'application/octet-stream' }); r.end(fs.readFileSync(f)); }).listen(WEB);
  const srv = spawn(process.execPath, [path.join(__dirname, '..', 'server', 'server.mjs')], { env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore' });
  await sleep(600);
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--host-resolver-rules=MAP *.supabase.co 127.0.0.1:9'] });
  const open = async phone => {
    const ctx = await browser.newContext(phone ? { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true } : { viewport: { width: 1280, height: 720 } });
    await ctx.addInitScript(FAKE); const pg = await ctx.newPage(); pg.errs = [];
    pg.on('pageerror', e => /CrazyGames/.test(e) || pg.errs.push(String(e)));
    await pg.goto(`http://localhost:${WEB}/index.html`); return pg;
  };
  try {
    const A = await open(false);
    const ok = await A.waitForFunction(() => window.__lb.gs && document.body.classList.contains('warm') && document.getElementById('warmBox'), null, { timeout: 60000 }).then(() => true, () => false);
    const t = await A.evaluate(() => ({ ...window.__lb, warm: document.getElementById('warmBox')?.textContent }));
    check('first visit: straight into the warm-up, gameplayStart sent', ok, JSON.stringify(t));
    const lat = await A.evaluate(() => performance.getEntriesByType('resource').filter(r => /models\/(rigged|dm\/(?!lantern))/.test(r.name)).map(r => Math.round(r.startTime)));
    const arena = await A.evaluate(() => Math.round(performance.getEntriesByType('resource').find(r => /lantern\.glb/.test(r.name))?.responseEnd || 0));
    await sleep(4000); const lat2 = await A.evaluate(() => performance.getEntriesByType('resource').filter(r => /models\/rigged/.test(r.name)).length);
    check('characters / other arenas wait for the warm-up arena download (no fight for bandwidth)', ok && lat2 > 0 && arena > 0 && lat.every(s => s >= arena - 30), `arena done ${arena}, first char ${Math.min(...lat)}, gs ${Math.round(t.gs)}`);
    await A.waitForFunction(() => /WAITING FOR PLAYERS/.test(document.getElementById('warmBox')?.textContent || ''), null, { timeout: 30000 }).catch(() => {});
    const B = await open(true);
    await A.waitForFunction(() => !document.body.classList.contains('warm'), null, { timeout: 60000 }).catch(() => {}); await sleep(1500);
    if (await A.evaluate(() => document.getElementById('clickGo')?.classList.contains('show'))) await A.mouse.click(640, 360);   // desktop: the click-to-play card (pointer lock) holds the HUD until clicked
    const both = await Promise.all([A, B].map(p => p.waitForFunction(() => !document.body.classList.contains('warm') && document.body.classList.contains('tdm') && /FIRST TO\s*10\b/.test(document.getElementById('hud')?.textContent || ''), null, { timeout: 90000 }).then(() => true, () => false)));
    if (!both.every(Boolean)) console.log(JSON.stringify(await Promise.all([A, B].map(p => p.evaluate(() => [document.body.className, document.getElementById('hud')?.textContent.slice(0, 300), [...document.querySelectorAll('.show')].map(e => e.id).join(',')])))));
    check('2nd player: both leave the warm-up into a TDM match, first to 10 (2 players)', both.every(Boolean), JSON.stringify(both));
    check('no page errors', !A.errs.length && !B.errs.length, [...A.errs, ...B.errs].slice(0, 3).join(' | '));
  } finally { await browser.close(); srv.kill(); web.close(); }
  console.log(`${results.filter(Boolean).length}/${results.length} passed`); process.exit(results.every(Boolean) ? 0 : 1);
})();

// Load-time benchmark for the CrazyGames build (dist/). Serves dist/ gzip-compressed like a CDN, fakes the CrazyGames SDK
// (records loadingStop + first gameplayStart), throttles network + CPU over CDP and reports times from navigation start.
// Usage: node tools/loadbench.cjs [profile...]   profiles: desk, fast4g, slow4g, chromebook, all (default all)
// Env: DIST=dist  RUNS=2  PORT=8799
const http = require('http'), fs = require('fs'), path = require('path'), zlib = require('zlib');
const { chromium } = require(require.resolve('playwright', { paths: [path.join(__dirname, '../tests'), __dirname] }));
const ROOT = path.resolve(process.env.DIST || path.join(__dirname, '../dist')), PORT = +process.env.PORT || 8799, RUNS = +process.env.RUNS || 2;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.glb': 'model/gltf-binary', '.mp3': 'audio/mpeg', '.ttf': 'font/ttf', '.woff2': 'font/woff2', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml' };
const gzCache = new Map(); let bytes = 0;
const srv = http.createServer((q, r) => {
  const u = decodeURIComponent(q.url.split('?')[0]); let f = path.join(ROOT, u.endsWith('/') ? u + 'index.html' : u);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
  const ext = path.extname(f), type = MIME[ext] || 'application/octet-stream';
  let body = fs.readFileSync(f); const h = { 'content-type': type, 'cache-control': 'public, max-age=3600' };
  if (/gzip/.test(q.headers['accept-encoding'] || '') && !/\.(mp3|png|jpg|webp|woff2)$/.test(f)) { body = gzCache.get(f) || gzCache.set(f, zlib.gzipSync(body, { level: 9 })).get(f); h['content-encoding'] = 'gzip'; }
  bytes += body.length; srv.log?.push([body.length, u, Date.now() - srv.t0]);
  const net = srv.net; if (!net) { r.writeHead(200, h); r.end(body); return; }
  // server-side network emulation (Chrome's CDP throttle measured ~5x slower than asked in this container, so it is not used):
  // one RTT before the first byte, then 8 KB chunks paced through one shared bandwidth bucket (all requests share the link)
  setTimeout(() => { r.writeHead(200, h); let o = 0;
    const next = () => { if (o >= body.length) { r.end(); return; }
      const n = Math.min(8192, body.length - o), t = Math.max(Date.now(), net.free); net.free = t + n * 8 / net.down;   // net.down in bits per ms (= kbps)
      setTimeout(() => { r.write(body.subarray(o, o + n)); o += n; next(); }, t + n * 8 / net.down - Date.now()); };
    next(); }, net.rtt);
});
const FAKE_SDK = `(() => { const T = window.__lb = { stop: 0, gs: 0 }; const data = new Map();
  const game = new Proxy({ loadingStart() {}, loadingStop() { T.stop ||= performance.now(); }, gameplayStart() { T.gs ||= performance.now(); }, gameplayStop() {}, settings: {} },
    { get: (o, k) => k in o ? o[k] : /^is/.test(k) ? false : (() => undefined) });
  const any = new Proxy({}, { get: () => (() => Promise.resolve(null)) });
  Object.defineProperty(window, 'CrazyGames', { writable: false, configurable: false, value: { SDK: { init: () => new Promise(r => setTimeout(r, 120)), game, ad: any, banner: any, user: { getUser: () => Promise.resolve(null), addAuthListener() {} }, data: { getItem: k => data.has(k) ? data.get(k) : null, setItem: (k, v) => data.set(k, v), removeItem: k => data.delete(k), clear: () => data.clear() }, environment: 'crazygames' } } }); })();   // read-only: the real SDK script (it still downloads, as on CrazyGames) can't replace it`;
// network profiles (kbps, ms RTT) + CPU slowdown. Chrome DevTools presets: Fast 4G = 9 Mbps / 1.5 Mbps / 60 ms (+ server latency), Slow 4G = 1.6 Mbps / 750 kbps / 150 ms
const P = {
  desk: { down: 20000, up: 5000, rtt: 40, cpu: 1, label: 'desktop, cable 20 Mbps' },
  fast4g: { down: 9000, up: 1500, rtt: 170, cpu: 4, label: 'mid phone: Fast 4G (9 Mbps, 170 ms) + 4x CPU' },
  chromebook: { down: 5000, up: 1000, rtt: 100, cpu: 6, label: 'school Chromebook: 5 Mbps Wi-Fi + 6x CPU' },
  slow4g: { down: 1600, up: 750, rtt: 150, cpu: 6, label: 'weak phone: Slow 4G (1.6 Mbps, 150 ms) + 6x CPU' },
};
async function run(browser, key, warm) {
  const p = P[key], ctx = await browser.newContext({ viewport: key === 'desk' || key === 'chromebook' ? { width: 1366, height: 768 } : { width: 844, height: 390 }, hasTouch: !(key === 'desk' || key === 'chromebook'), isMobile: !(key === 'desk' || key === 'chromebook') });
  await ctx.addInitScript(FAKE_SDK);
  let pg = await ctx.newPage(); const cdp = await ctx.newCDPSession(pg);
  srv.net = { down: p.down, rtt: p.rtt, free: 0 };
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: p.cpu });
  const errs = []; pg.on('pageerror', e => /CrazyGames/.test(e) || errs.push(String(e))); if (process.env.DBG) pg.on('console', m => console.log('PAGE', m.text().slice(0, 150)));
  if (warm) { await pg.goto(`http://localhost:${PORT}/index.html`); await pg.waitForFunction(() => window.__lb.gs || window.__lb.stop, null, { timeout: 120000 }).catch(() => {}); await pg.waitForTimeout(3000); await pg.close(); pg = await ctx.newPage(); pg.on('pageerror', e => /CrazyGames/.test(e) || errs.push(String(e))); const c2 = await ctx.newCDPSession(pg); await c2.send('Emulation.setCPUThrottlingRate', { rate: p.cpu }); }
  bytes = 0; const got = []; srv.log = got; srv.t0 = Date.now();
  await pg.goto(`http://localhost:${PORT}/index.html`, { waitUntil: 'commit' });
  await pg.waitForFunction(w => window.__lb.gs || (w && window.__lb.stop && document.querySelector('#lobby.show')), warm,  { timeout: +process.env.TMO || 120000, polling: 50 }).catch(() => {});
  if (process.env.DBG) console.log('DBG', errs, await pg.evaluate(() => [JSON.stringify(window.__lb), typeof CrazyGames, window.__noSDK, document.getElementById('ltext')?.textContent, document.getElementById('lbar')?.firstElementChild?.style.width, performance.getEntriesByType('resource').filter(r => !r.responseEnd).map(r => r.name).join(',')]));
  const t = await pg.evaluate(() => { const n = performance.getEntriesByType('navigation')[0]; const pnt = performance.getEntriesByType('paint').find(e => e.name === 'first-contentful-paint'); const rs = performance.getEntriesByType('resource'); window.__rs = rs.filter(r => /lantern\.glb|three\.core|game\.js$/.test(r.name)).map(r => `${r.name.split('/').pop()} ${r.startTime | 0}->${r.responseEnd | 0} ${r.encodedBodySize}`).join(' | ');
    return { rs: window.__rs, fcp: pnt?.startTime | 0, stop: window.__lb.stop | 0, gs: window.__lb.gs | 0, dcl: n?.domContentLoadedEventEnd | 0 }; });
  const pre = got.filter(g => g[2] < (t.gs || t.stop)); if (process.env.RS) console.log(t.rs); t.kb = Math.round(pre.reduce((a, g) => a + g[0], 0) / 1024); t.n = pre.length;
  if (process.env.LIST) console.log(got.map(([n, u, ms]) => `${String(ms).padStart(6)}ms ${String(n / 1024 | 0).padStart(5)}K ${u}${ms > t.gs ? '  (after play)' : ''}`).join('\n')); t.errs = errs.slice(0, 3);
  await ctx.close(); return t;
}
(async () => {
  await new Promise(r => srv.listen(PORT, r));
  const want = process.argv.slice(2).filter(a => a in P); const keys = want.length ? want : Object.keys(P);
  const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--host-resolver-rules=MAP sdk.crazygames.com 127.0.0.1:9, MAP *.supabase.co 127.0.0.1:9, MAP *.onrender.com 127.0.0.1:9',   // SDK faked; telemetry + game server offline (route()/setBlockedURLs break the cache / throttling)
    '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
  const out = {};
  for (const k of keys) for (const warm of [false, true]) {
    const rs = []; for (let i = 0; i < RUNS; i++) rs.push(await run(browser, k, warm));
    const med = f => rs.map(r => r[f]).sort((a, b) => a - b)[Math.floor(rs.length / 2)];
    const row = { fcp: med('fcp'), menu: med('stop'), play: med('gs'), kb: med('kb'), n: med('n'), errs: rs.flatMap(r => r.errs).slice(0, 2) };
    out[`${k}${warm ? ' (return visit)' : ''}`] = row;
    console.log(`${(k + (warm ? ' repeat' : ' first')).padEnd(18)} FCP ${String(row.fcp).padStart(5)} ms | loaded ${String(row.menu).padStart(6)} ms | playing ${row.play ? String(row.play).padStart(6) + ' ms' : ' lobby  '} | ${String(row.kb).padStart(6)} KB in ${row.n} files before play   ${P[k].label}${row.errs.length ? '  ERR ' + row.errs.join(' / ') : ''}`);
  }
  if (process.env.OUT) fs.writeFileSync(process.env.OUT, JSON.stringify(out, null, 1));
  await browser.close(); srv.close();
})();

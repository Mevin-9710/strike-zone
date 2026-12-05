// Virtual clock for server/server.mjs: real time until stdin says "manual", then time moves only on "adv <ms>" lines.
// Every timer (setTimeout/setInterval) runs on this clock. Replies "ok <vnow>" after each advance.
const rpn = performance.now.bind(performance), rdn = Date.now, rsi = setInterval, d0 = rdn(), p0 = rpn();
let manual = false, vt = 0, base = 0;   // vt: virtual ms since start
const vnow = () => manual ? vt : (rpn() - p0);
performance.now = () => p0 + vnow();
Date.now = () => d0 + Math.floor(vnow());
let seq = 0; const timers = new Map();
function add(f, ms, rep, a) { const id = ++seq; timers.set(id, { f, at: vnow() + Math.max(0, +ms || 0), ms: Math.max(1, +ms || 0), rep, a }); return { id, unref() { return this; }, ref() { return this; }, hasRef: () => true, refresh() { return this; }, [Symbol.toPrimitive]: () => id }; }
function clear(t) { if (t == null) return; timers.delete(typeof t === 'object' ? t.id : t); }
globalThis.setTimeout = (f, ms, ...a) => add(f, ms, false, a);
globalThis.setInterval = (f, ms, ...a) => add(f, ms, true, a);
globalThis.clearTimeout = clear; globalThis.clearInterval = clear;
function fire(until) {
  for (;;) {
    let best = null, bid = 0;
    for (const [id, t] of timers) if (t.at <= until && (!best || t.at < best.at)) { best = t; bid = id; }
    if (!best) return;
    if (manual) vt = Math.max(vt, best.at);
    if (best.rep) best.at += best.ms; else timers.delete(bid);
    try { best.f(...best.a); } catch (e) { console.error(e); }
  }
}
rsi(() => { if (!manual) fire(vnow()); }, 2);
let buf = '';
process.stdin.on('data', d => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
  if (l === 'manual') { vt = vnow(); manual = true; process.stdout.write('@@vc ' + vt + '\n'); }
  else if (l.startsWith('adv ')) { const to = vt + Number(l.slice(4)); fire(to); vt = to; process.stdout.write('@@vc ' + vt.toFixed(0) + '\n'); } } });

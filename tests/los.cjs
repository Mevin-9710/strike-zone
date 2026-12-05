// Server line of sight (server/los.mjs): shots must not land on players hidden behind walls, and must land on players you can see.
// Before 5 Dec 2026 0.5-10% of hidden pairs were accepted (walls trimmed 0.35 m left slits at box joints; shoulder points in a
// wall switched it off) and arena 1 refused 6% of visible ones (eye at 1.5 m, below its chest-high walls).
// No browser, no server: loads server/maps.json and compares losOk with a strict check on random shooter/victim pairs.
// Run:  cd tests && node los.cjs
const fs = require('fs'), path = require('path');
const results = [];
const check = (name, ok, info = '') => { results.push({ name, ok }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info ? '  [' + info + ']' : ''}`); };

let seed = 12345; const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296);   // fixed: same pairs every run
const cut = (bs, a, c) => {                                                       // strict: any box (no trimming, no grid) on the segment a -> c
  const d = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  for (const b of bs) {
    let t0 = 0, t1 = 1, ok = true;
    for (let k = 0; k < 3 && ok; k++) {
      if (Math.abs(d[k]) < 1e-9) { if (a[k] < b[k] || a[k] > b[k + 3]) ok = false; continue; }
      let u = (b[k] - a[k]) / d[k], v = (b[k + 3] - a[k]) / d[k]; if (u > v) [u, v] = [v, u];
      t0 = Math.max(t0, u); t1 = Math.min(t1, v); if (t0 > t1) ok = false;
    }
    if (ok) return true;
  }
  return false;
};
const free = (bs, p) => !bs.some(b => p[0] > b[0] - 0.4 && p[0] < b[3] + 0.4 && p[2] > b[2] - 0.4 && p[2] < b[5] + 0.4 && p[1] + 1.8 > b[1] && p[1] < b[4]);
function visible(bs, s, v) {                                                      // any of 41 points on the victim's body (capsule r 0.33, head) seen from the eye
  const eye = [s[0], s[1] + 1.75, s[2]];
  for (const h of [0.5, 0.9, 1.2, 1.5, 1.75]) for (let a = 0; a < 8; a++) {
    const r = h > 1.6 ? 0.2 : 0.33; if (!cut(bs, eye, [v[0] + Math.cos(a * Math.PI / 4) * r, v[1] + h, v[2] + Math.sin(a * Math.PI / 4) * r])) return true;
  }
  return !cut(bs, eye, [v[0], v[1] + 1.75, v[2]]);
}

(async () => {
  const { losOk } = await import(path.join(__dirname, '..', 'server', 'los.mjs'));
  const maps = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'server', 'maps.json'))).maps;
  const NAMES = ['arena 1', 'arena 2', 'arena 3', 'arena 4', 'Island Ring (BR)'];
  maps.forEach((bs, mi) => {
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const b of bs) { x0 = Math.min(x0, b[0]); x1 = Math.max(x1, b[3]); z0 = Math.min(z0, b[2]); z1 = Math.max(z1, b[5]); }
    const ground = (x, z) => { let y = 0; for (const b of bs) if (x > b[0] - 0.4 && x < b[3] + 0.4 && z > b[2] - 0.4 && z < b[5] + 0.4 && b[4] < 0.6) y = Math.max(y, b[4]); return y; };
    let n = 0, hidden = 0, seen = 0, throughWall = 0, refused = 0;
    while (n < 6000) {
      const s = [x0 + rnd() * (x1 - x0), 0, z0 + rnd() * (z1 - z0)], v = [x0 + rnd() * (x1 - x0), 0, z0 + rnd() * (z1 - z0)];
      s[1] = ground(s[0], s[2]); v[1] = ground(v[0], v[2]);
      if (!free(bs, s) || !free(bs, v)) continue;
      const L = Math.hypot(v[0] - s[0], v[2] - s[2]); if (L > 80 || L < 3) continue; n++;
      const vis = visible(bs, s, v), ok = losOk(mi, s, v);
      if (vis) { seen++; if (!ok) refused++; } else { hidden++; if (ok) throughWall++; }
    }
    const tw = throughWall / Math.max(1, hidden), rf = refused / Math.max(1, seen);
    check(`${NAMES[mi]}: hidden players can't be hit`, tw < 0.005, `${throughWall} of ${hidden} hidden pairs accepted (${(tw * 100).toFixed(2)}%), was 0.5-10% before 5 Dec`);
    check(`${NAMES[mi]}: visible players can be hit`, rf < 0.05, `${refused} of ${seen} visible pairs refused (${(rf * 100).toFixed(2)}%)`);
  });

  // speed: the server runs this for every hit and for send-rate checks (up to 60 a tick per room)
  const t0 = process.hrtime.bigint(); let k = 0;
  for (let i = 0; i < 50000; i++) if (losOk(4, [rnd() * 300, 0, rnd() * 300], [rnd() * 300, 0, rnd() * 300])) k++;
  const us = Number(process.hrtime.bigint() - t0) / 1000 / 50000;
  check('fast enough (< 20 us per check)', us < 20, `${us.toFixed(1)} us`);

  const fail = results.filter(r => !r.ok).length;
  console.log(`\n${results.length - fail}/${results.length} passed`); process.exit(fail ? 1 : 0);
})();

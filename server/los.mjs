// Server line of sight for hits. The map colliders (server/maps.json, made by tools/export_server_maps.cjs) sit on a 4 m grid.
// A hit is refused when every line from the shooter's eye to the victim's head, chest and both shoulders is blocked. The victim
// is checked where the shooter's screen showed it (server.mjs rewinds it), so walls are NOT trimmed: walls are rows of touching
// boxes, and any trim opens a slit at every joint that shots went through. A target point that sits inside a box (a shoulder in a wall the
// victim hugs) is not used: it would make that wall invisible to the line. Low cover (under 1 m) is ignored: legs over a crate
// are fair game. Map index: 0-3 the arenas (world/dm-maps.js order), 4 Island Ring.
// 5 Dec 2026: boxes were shrunk 0.35 m, the grid walk sampled every 1.5 m (could skip a cell corner), shoulders 0.45 m out and any box holding a target point skipped; ~4-10% of accepted hits on
// a random sample were on players fully hidden behind walls, mostly through those slits (tests/los.cjs).
import fs from 'node:fs';
const LOS_CELL = 4, EYE = 1.75, SHOULDER = 0.3;
const LOS = (() => {
  let raw; try { raw = JSON.parse(fs.readFileSync(new URL('./maps.json', import.meta.url))); } catch { console.log('maps.json missing: no line-of-sight checks'); return []; }
  return raw.maps.map(list => {
    const grid = new Map(), boxes = [];
    for (const a of list) {
      if (a[4] - a[1] < 1) continue;                                                     // low cover: a crouch/peek over it is fine
      const b = { a: a.slice(0, 6), s: 0 };
      boxes.push(b);
      for (let x = Math.floor(b.a[0] / LOS_CELL); x <= Math.floor(b.a[3] / LOS_CELL); x++)
        for (let z = Math.floor(b.a[2] / LOS_CELL); z <= Math.floor(b.a[5] / LOS_CELL); z++) { const k = x * 4096 + z; let l = grid.get(k); if (!l) grid.set(k, l = []); l.push(b); }
    }
    return { grid, boxes };
  });
})();
let losStamp = 0;
const inBox = (b, x, y, z) => x > b[0] && x < b[3] && y > b[1] && y < b[4] && z > b[2] && z < b[5];
function boxCut(b, ax, ay, az, dx, dy, dz) {                                            // slab test: does the segment a -> a+d cut box b?
  let t0 = 0, t1 = 1;
  for (let k = 0; k < 3; k++) {
    const p = k === 0 ? ax : k === 1 ? ay : az, d = k === 0 ? dx : k === 1 ? dy : dz, lo = b[k], hi = b[k + 3];
    if (Math.abs(d) < 1e-9) { if (p < lo || p > hi) return false; continue; }
    let u = (lo - p) / d, v = (hi - p) / d; if (u > v) { const w = u; u = v; v = w; }
    if (u > t0) t0 = u; if (v < t1) t1 = v; if (t0 > t1) return false;
  }
  return true;
}
function segBlocked(m, ax, ay, az, bx, by, bz) {                                         // does any box cut the segment a->b?
  const dx = bx - ax, dy = by - ay, dz = bz - az, st = ++losStamp;
  let cx = Math.floor(ax / LOS_CELL), cz = Math.floor(az / LOS_CELL);                   // walk every grid cell under the segment (2D DDA)
  const ex = Math.floor(bx / LOS_CELL), ez = Math.floor(bz / LOS_CELL), sx = dx > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1;
  const ix = Math.abs(dx) > 1e-9 ? LOS_CELL / Math.abs(dx) : Infinity, iz = Math.abs(dz) > 1e-9 ? LOS_CELL / Math.abs(dz) : Infinity;
  let tx = Math.abs(dx) > 1e-9 ? ((sx > 0 ? (cx + 1) * LOS_CELL : cx * LOS_CELL) - ax) / dx : Infinity;
  let tz = Math.abs(dz) > 1e-9 ? ((sz > 0 ? (cz + 1) * LOS_CELL : cz * LOS_CELL) - az) / dz : Infinity;
  for (let n = 0; n < 4096; n++) {
    const l = m.grid.get(cx * 4096 + cz);
    if (l) for (const o of l) {
      if (o.s === st) continue; o.s = st;
      if (inBox(o.a, ax, ay, az)) continue;                                              // the shooter's eye inside a box (a low ceiling): that box can't hide anything
      if (boxCut(o.a, ax, ay, az, dx, dy, dz)) return true;
    }
    if (cx === ex && cz === ez) break;
    if (tx < tz) { if (tx > 1) break; cx += sx; tx += ix; } else { if (tz > 1) break; cz += sz; tz += iz; }
  }
  return false;
}
const _pt = new Float64Array(12);
function pointFree(m, x, y, z) {                                                         // the point is not inside any box
  const l = m.grid.get(Math.floor(x / LOS_CELL) * 4096 + Math.floor(z / LOS_CELL)); if (!l) return true;
  for (const o of l) if (inBox(o.a, x, y, z)) return false;
  return true;
}
export function losOk(map, s, v) {                                                      // s, v: [x, y, z] feet positions of shooter and victim
  const m = LOS[map]; if (!m) return true;
  const ex = s[0], ey = s[1] + EYE, ez = s[2], dx = v[0] - ex, dz = v[2] - ez, l = Math.hypot(dx, dz) || 1, ox = -dz / l * SHOULDER, oz = dx / l * SHOULDER;
  _pt[0] = v[0]; _pt[1] = v[1] + 1.75; _pt[2] = v[2];                                    // head top, chest, both shoulders
  _pt[3] = v[0]; _pt[4] = v[1] + 1.1; _pt[5] = v[2];
  _pt[6] = v[0] + ox; _pt[7] = v[1] + 1.3; _pt[8] = v[2] + oz;
  _pt[9] = v[0] - ox; _pt[10] = v[1] + 1.3; _pt[11] = v[2] - oz;
  let used = 0;
  for (let i = 0; i < 12; i += 3) {
    if (!pointFree(m, _pt[i], _pt[i + 1], _pt[i + 2])) continue; used++;
    if (!segBlocked(m, ex, ey, ez, _pt[i], _pt[i + 1], _pt[i + 2])) return true;
  }
  return !used;                                                                          // every point inside a box: bad data, don't punish the shooter
}
export const losMaps = () => LOS.length;


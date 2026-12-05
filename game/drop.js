// Battle royale drop: a drop ship crosses Island Ring, everyone rides it, jumps when they like (auto-jump at the end),
// skydives (steer with the move keys / stick), the glider opens 35 m above the ground (or earlier on JUMP), then lands.
// Every client flies the same ship: the path comes from the round seed, the time from the round start (server br.el).
import * as THREE from 'three';

export const DROP = {
  alt: 140,         // ship altitude (m): a long, readable drop
  speed: 15,        // ship speed (m/s): faster since the island doubled (Dec 2026), the ride stays ~31 s
  wait: 4,          // s after the round start before the ship moves (first players load the island)
  from: -265,       // path start (m along the path from the island centre, over the sea)
  open: -210,       // doors open (over the island's edge)
  eject: 205,       // last chance: everyone still aboard jumps here
  to: 330,          // the ship leaves the scene here
  fall: 8,          // freefall speed (m/s); looking down dives faster. ~13 s of freefall from the ship
  dive: 15,
  fallH: 13,        // freefall steering speed
  glideAGL: 35,     // glider opens this high above the ground
  glide: 3,         // glider sink rate: ~12 s of gentle glide from glideAGL
  glideH: 10,       // glider steering speed
  minFree: 1,       // s of freefall before JUMP can open the glider
  window: 90,       // s after the round start during which anyone can still be in the air
};
export const rideEnd = () => DROP.wait + (DROP.eject - DROP.from) / DROP.speed;   // s after the round start: the auto-jump
export const openAt = () => DROP.wait + (DROP.open - DROP.from) / DROP.speed;     // s after the round start: doors open

// the round's flight line: through the island centre +- 70 m, any heading
export function shipPath(seed, C) {
  const h1 = Math.imul(seed ^ 0x9e3779b9, 2654435761) >>> 0, h2 = Math.imul(seed ^ 0x5bd1e995, 1597334677) >>> 0;
  const a = h1 / 4294967296 * Math.PI * 2, off = (h2 / 4294967296 - 0.5) * 140, dx = Math.cos(a), dz = Math.sin(a);
  return { cx: C - dz * off, cz: C + dx * off, dx, dz, yaw: Math.atan2(dx, dz) };
}
export const shipS = el => DROP.from + Math.max(0, el - DROP.wait) * DROP.speed;    // distance along the path at el s after the round start
export function shipAt(P, el, out) { const s = shipS(el); return out.set(P.cx + P.dx * s, DROP.alt, P.cz + P.dz * s); }
// when a ship at distance s is nearest to x,z (s along the path)
export const alongPath = (P, x, z) => (x - P.cx) * P.dx + (z - P.cz) * P.dz;

const lam = c => new THREE.MeshLambertMaterial({ color: c, flatShading: true });
// fuselage: rings along z (centre height, half width, half height), flat belly, joined into one mesh
function loft(sec, n = 20) {
  const pos = [], idx = [];
  for (const [z, cy, rx, ry, flat = 0.82] of sec) for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; pos.push(Math.cos(a) * rx, Math.max(cy + Math.sin(a) * ry, cy - ry * flat), z); }
  for (let s = 0; s < sec.length - 1; s++) for (let i = 0; i < n; i++) { const a = s * n + i, b = s * n + (i + 1) % n, c = a + n, d = b + n; idx.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
// a patch of the fuselage surface (z0..z1 along the body, angles a0..a1 around it, 90 deg = top), lifted 2 cm: windows
function skin(sec, z0, z1, a0, a1, nz = 6, na = 6) {
  const at = z => { let i = 0; while (i < sec.length - 2 && sec[i + 1][0] > z) i++; const A = sec[i], B = sec[i + 1], t = (A[0] - z) / (A[0] - B[0]); return [1, 2, 3].map(k => A[k] + (B[k] - A[k]) * t); };
  const pos = [], idx = [];
  for (let j = 0; j <= nz; j++) { const z = z0 + (z1 - z0) * j / nz, [cy, rx, ry] = at(z); for (let i = 0; i <= na; i++) { const a = a0 + (a1 - a0) * i / na; pos.push(Math.cos(a) * (rx + 0.02), cy + Math.sin(a) * (ry + 0.02), z); } }
  for (let j = 0; j < nz; j++) for (let i = 0; i < na; i++) { const p = j * (na + 1) + i, q = p + na + 1; idx.push(p, p + 1, q, p + 1, q + 1, q); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
// a flat swept panel (wing, tailplane): planform points [x, z] in the x-z plane, `t` thick, top at y = 0
function panel(pts, t) {
  const sh = new THREE.Shape(); pts.forEach(([x, z], i) => i ? sh.lineTo(x, z) : sh.moveTo(x, z));
  const g = new THREE.ExtrudeGeometry(sh, { depth: t, bevelEnabled: false }); g.rotateX(Math.PI / 2); return g;   // shape y -> world z, thickness downward
}
// a fin: profile points [z, y] in the z-y plane, `t` thick, centred on x = 0
function fin(pts, t) {
  const sh = new THREE.Shape(); pts.forEach(([z, y], i) => i ? sh.lineTo(z, y) : sh.moveTo(z, y));
  const g = new THREE.ExtrudeGeometry(sh, { depth: t, bevelEnabled: false }); g.rotateY(-Math.PI / 2); g.translate(t / 2, 0, 0); return g;   // shape x -> world z
}
// the drop ship: a heavy-lift jet transport (high swept wings with drooping tips and winglets, four podded engines,
// T-tail, upswept tail with the ramp open). Light grey with Blastline yellow/blue trim. ~30 m long, nose toward +z.
export function buildShip() {
  const g = new THREE.Group(), H = lam(0xa9b2bd), U = lam(0x7f8996), D = lam(0x2a3142), Y = lam(0xffd23b), B = lam(0x2f5bff), G = new THREE.MeshLambertMaterial({ color: 0x1d2b4a, side: THREE.DoubleSide }), E = lam(0x7d8794);
  const add = (geo, m, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); g.add(o); return o; };
  // fuselage: rounded nose, long straight body, tail sweeping up to the fin
  const NOSE = [[15.6, -0.5, 0.05, 0.05], [15.3, -0.4, 0.9, 0.8], [14.6, -0.25, 1.6, 1.5], [13.4, -0.05, 2.15, 2.05], [11.8, 0.05, 2.45, 2.4]];
  add(loft([[15.6, -0.5, 0.05, 0.05], [15.3, -0.4, 0.9, 0.8], [14.6, -0.25, 1.6, 1.5], [13.4, -0.05, 2.15, 2.05], [11.8, 0.05, 2.45, 2.4], [9, 0.1, 2.55, 2.5],
    [-5, 0.1, 2.55, 2.5], [-7.5, 0.45, 2.35, 2.15, 0.6], [-10, 1.1, 1.85, 1.6, 0.5], [-12.5, 1.8, 1.2, 1.05, 0.5], [-14.4, 2.3, 0.6, 0.55, 0.5], [-15.1, 2.45, 0.1, 0.1]]), H);
  add(new THREE.BoxGeometry(5.12, 0.45, 20), B, 0, -0.55, 1.5);                           // blue cheat line along the side
  // cockpit glass: panes cut from the nose surface itself (same curve, lifted 2 cm), 4 across the front + 2 on each side
  for (const [a0, a1] of [[0.95, 1.33], [1.37, 1.55], [1.59, 1.77], [1.81, 2.19]]) add(skin(NOSE, 13.55, 14.45, a0, a1), G);
  for (const [a0, a1] of [[0.5, 0.78], [2.36, 2.64]]) add(skin(NOSE, 13.0, 13.6, a0, a1), G);
  for (const s of [-1, 1]) add(new THREE.BoxGeometry(1.1, 1.5, 9), U, s * 2.55, -1.35, -0.5);   // main gear pods on the belly sides
  add(new THREE.BoxGeometry(3, 0.15, 4.5), U, 0, -1.1, -10.6, -0.35);                     // cargo ramp, lowered
  add(new THREE.BoxGeometry(3, 1.6, 0.2), D, 0, 0.2, -8.6);                                // dark hold behind it
  // wings: high-mounted on top of the body, swept back, drooping toward the tips, upturned winglets
  const sw = Math.tan(0.45), span = 17, root = 7.5, tip = 2.4;
  for (const s of [-1, 1]) {
    const w = new THREE.Group(); w.position.set(0, 2.35, 3.2); w.rotation.z = s * -0.07; g.add(w);   // anhedral
    const pts = [[1, 0], [span, -sw * span], [span, -sw * span - tip], [1, -root]].map(([x, z]) => [x * s, z]);
    const wm = new THREE.Mesh(panel(pts, 0.55), H); w.add(wm);
    const tz = -sw * span; const wl = new THREE.Mesh(fin([[tz, 0], [tz - tip * 0.9, 0], [tz - tip * 1.1, 2.2], [tz - tip * 0.55, 2.2]], 0.25), Y); wl.position.x = s * span; w.add(wl);   // winglet
    for (const f of [0.33, 0.62]) {                                                        // two engines under each wing
      const x = span * f, le = -sw * x, ny = -1.6, nz = le + 1.2;
      const nac = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.7, 4.2, 14), E); nac.rotation.x = Math.PI / 2; nac.position.set(s * x, ny, nz - 1.4); w.add(nac);
      const lip = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 0.92, 0.45, 14), Y); lip.rotation.x = Math.PI / 2; lip.position.set(s * x, ny, nz + 0.75); w.add(lip);
      const fan = new THREE.Mesh(new THREE.CircleGeometry(0.78, 14), D); fan.position.set(s * x, ny, nz + 0.99); w.add(fan);
      const py = new THREE.Mesh(new THREE.BoxGeometry(0.3, 1.2, 3.2), H); py.position.set(s * x, -0.75, nz - 1.6); w.add(py);   // pylon
    }
  }
  // T-tail: swept fin on the upswept tail, tailplane across its top
  add(fin([[-9.6, 1.6], [-15, 1.6], [-16.6, 8.6], [-13.4, 8.6]], 0.55), H);
  add(fin([[-13.6, 7.3], [-16.25, 7.3], [-16.6, 8.6], [-13.4, 8.6]], 0.6), Y);            // yellow fin cap
  const tsw = Math.tan(0.5);
  for (const s of [-1, 1]) add(panel([[0, 0], [7, -tsw * 7], [7, -tsw * 7 - 1.6], [0, -3.6]].map(([x, z]) => [x * s, z]), 0.4), H, 0, 9.0, -13.3);
  g.userData.props = [];                                                                   // jets: nothing spins
  g.userData.trails = [];                                                                  // wingtip vapour trails (fun effect)
  for (const s of [-1, 1]) { const t = vaporTrail(); t.position.set(s * 16.95, 1.25, -7.6); g.add(t); g.userData.trails.push(t); }
  return g;
}
// a wingtip vapour trail: two crossed tapering ribbons streaming back 45 m, white, fading out along the length and at the edges
let _trailTex = null;
function vaporTrail(len = 45) {
  if (!_trailTex && typeof document !== 'undefined') {
    const c = document.createElement('canvas'); c.width = 64; c.height = 256; const x = c.getContext('2d');
    const gl = x.createLinearGradient(0, 0, 0, 256); gl.addColorStop(0, 'rgba(255,255,255,1)'); gl.addColorStop(0.25, 'rgba(255,255,255,.75)'); gl.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = gl; x.fillRect(0, 0, 64, 256);
    x.globalCompositeOperation = 'destination-in'; const ge = x.createLinearGradient(0, 0, 64, 0); ge.addColorStop(0, 'rgba(0,0,0,0)'); ge.addColorStop(0.5, 'rgba(0,0,0,1)'); ge.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = ge; x.fillRect(0, 0, 64, 256); _trailTex = new THREE.CanvasTexture(c);
  }
  const pos = [], uv = [], idx = [], n = 12;
  for (const vert of [0, 1]) for (let i = 0; i <= n; i++) {                              // ribbons 0.25 m wide at the tip, 2.4 m at the end
    const k = i / n, z = -k * len, w = 0.25 + 2.2 * k * k, b = pos.length / 3;
    if (vert) pos.push(0, -w, z, 0, w, z); else pos.push(-w, 0, z, w, 0, z);
    uv.push(0, 1 - k, 1, 1 - k);
    if (i) idx.push(b - 2, b - 1, b, b - 1, b + 1, b);
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx);
  return new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: _trailTex, color: 0xffffff, transparent: true, opacity: 0.6, depthWrite: false, side: THREE.DoubleSide, fog: true }));
}
// a glider wing: a bright arched canopy on lines; origin at the rider's hands, wing ~2.6 m above
export function buildGlider(c1 = 0xff4fa3, c2 = 0xffd23b) {
  const g = new THREE.Group(), segs = 6, span = 2.3, th = 1.9;
  for (let i = 0; i < segs; i++) {
    const geo = new THREE.CylinderGeometry(span, span, 1.5, 3, 1, true, -th / 2 + th * i / segs, th / segs);
    const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: i % 2 ? c2 : c1, emissive: i % 2 ? c2 : c1, emissiveIntensity: 0.45, side: THREE.DoubleSide, flatShading: true }));   // emissive: lit from below too, no dark underside
    m.rotation.x = -Math.PI / 2; m.position.y = 2.6 - span; g.add(m);                                  // cylinder axis along z: the arc spans left-right over the head
  }
  const pts = [], tip = Math.sin(th / 2) * span, hy = 2.6 - span + Math.cos(th / 2) * span;
  for (const x of [-tip, tip]) for (const z of [-0.7, 0.7]) pts.push(0, 0, 0, x, hy, z);
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  g.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0x2a3142 })));
  return g;
}
export function disposeObj(o) { o.removeFromParent(); o.traverse(m => { if (m.geometry) m.geometry.dispose(); if (m.material) m.material.dispose(); }); }

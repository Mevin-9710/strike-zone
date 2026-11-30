// Battle royale drop: a drop ship crosses Island Ring, everyone rides it, jumps when they like (auto-jump at the end),
// skydives (steer with the move keys / stick), the glider opens 30 m above the ground (or earlier on JUMP), then lands.
// Every client flies the same ship: the path comes from the round seed, the time from the round start (server br.el).
import * as THREE from 'three';

export const DROP = {
  alt: 95,          // ship altitude (m)
  speed: 11,        // ship speed (m/s)
  wait: 4,          // s after the round start before the ship moves (first players load the island)
  from: -150,       // path start (m along the path from the island centre, over the sea)
  open: -100,       // doors open (over the island's edge)
  eject: 112,       // last chance: everyone still aboard jumps here
  to: 200,          // the ship leaves the scene here
  fall: 24,         // freefall speed (m/s); looking down dives faster
  dive: 34,
  fallH: 15,        // freefall steering speed
  glideAGL: 30,     // glider opens this high above the ground
  glide: 5.5,       // glider sink rate
  glideH: 11,       // glider steering speed
  minFree: 1,       // s of freefall before JUMP can open the glider
  window: 90,       // s after the round start during which anyone can still be in the air
};
export const rideEnd = () => DROP.wait + (DROP.eject - DROP.from) / DROP.speed;   // s after the round start: the auto-jump
export const openAt = () => DROP.wait + (DROP.open - DROP.from) / DROP.speed;     // s after the round start: doors open

// the round's flight line: through the island centre +- 35 m, any heading
export function shipPath(seed, C) {
  const h1 = Math.imul(seed ^ 0x9e3779b9, 2654435761) >>> 0, h2 = Math.imul(seed ^ 0x5bd1e995, 1597334677) >>> 0;
  const a = h1 / 4294967296 * Math.PI * 2, off = (h2 / 4294967296 - 0.5) * 70, dx = Math.cos(a), dz = Math.sin(a);
  return { cx: C - dz * off, cz: C + dx * off, dx, dz, yaw: Math.atan2(dx, dz) };
}
export const shipS = el => DROP.from + Math.max(0, el - DROP.wait) * DROP.speed;    // distance along the path at el s after the round start
export function shipAt(P, el, out) { const s = shipS(el); return out.set(P.cx + P.dx * s, DROP.alt, P.cz + P.dz * s); }
// when a ship at distance s is nearest to x,z (s along the path)
export const alongPath = (P, x, z) => (x - P.cx) * P.dx + (z - P.cz) * P.dz;

const lam = c => new THREE.MeshLambertMaterial({ color: c, flatShading: true });
// the drop ship: a chunky cargo plane in Blastline colours (yellow body, blue stripe, red nose, twin props), nose toward +z
export function buildShip() {
  const g = new THREE.Group(), Y = lam(0xffd23b), B = lam(0x2f5bff), R = lam(0xe3141b), D = lam(0x2a3142), W = lam(0xf7f4ee), C = lam(0x36d6f0);
  const add = (geo, m, x, y, z, rx = 0, ry = 0, rz = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); g.add(o); return o; };
  add(new THREE.BoxGeometry(4.2, 3.8, 13), Y, 0, 0, 0);                                    // fuselage
  add(new THREE.BoxGeometry(4.3, 0.7, 13.1), B, 0, -0.6, 0);                               // stripe
  add(new THREE.CylinderGeometry(1.2, 2.1, 3.2, 8), R, 0, -0.1, 8.1, Math.PI / 2);         // nose
  add(new THREE.BoxGeometry(3.4, 1.1, 1.2), C, 0, 1.0, 7.0, -0.5);                         // cockpit glass
  add(new THREE.BoxGeometry(3.4, 2.6, 4.5), Y, 0, 0.6, -8.4, 0.28);                        // tail boom
  add(new THREE.BoxGeometry(0.5, 4.2, 3), R, 0, 3.4, -9.6, 0.2);                           // fin
  add(new THREE.BoxGeometry(9, 0.35, 2.2), Y, 0, 1.8, -9.8);                              // tailplane
  add(new THREE.BoxGeometry(26, 0.6, 4.2), W, 0, 1.4, 1.2);                               // wings
  add(new THREE.BoxGeometry(3, 0.62, 4.25), R, 11.6, 1.4, 1.2); add(new THREE.BoxGeometry(3, 0.62, 4.25), R, -11.6, 1.4, 1.2);   // wing tips
  add(new THREE.BoxGeometry(3.6, 0.3, 4), D, 0, -1.6, -6.3, -0.35);                        // open ramp at the back
  g.userData.props = [];
  for (const x of [-6.5, 6.5]) {
    add(new THREE.CylinderGeometry(1, 1.1, 4.5, 8), B, x, 0.9, 2.2, Math.PI / 2);           // engines
    const p = new THREE.Group(); p.position.set(x, 0.9, 4.6); g.add(p); g.userData.props.push(p);
    for (let i = 0; i < 3; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.5, 3.6, 0.15), D); b.rotation.z = i * Math.PI / 3 * 2; p.add(b); }
  }
  return g;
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

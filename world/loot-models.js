// Battle royale loot models: low-poly, vertex-coloured, one InstancedMesh per kind (one draw call each).
// Every kind has its own silhouette so it reads at a glance (no light beams):
//   chest  treasure chest: wood, gold bands, round lid, rarity-coloured lid strip + gem   (opened chests stay, lid up)
//   box    death box: dark footlocker, yellow corners, rarity-coloured lid + side stripe, a little rarity flag
//   gun    a rifle floating over a pad, both in the rarity colour
//   med    white medkit with red crosses over a red pad
//   armor  cyan shield badge over a cyan pad
// Parts marked `t` take the instance colour (rarity / kind); the rest keep their painted colour.
// Floating pickups spin and bob in the vertex shader (no per-frame matrix updates).
import * as THREE from 'three';
import { mergeGeometries } from '../lib/addons/utils/BufferGeometryUtils.js';
import { toonGradient } from '../game/toon.js';

const WOOD = 0x7a4220, WOOD_L = 0x9e5424, WOOD_D = 0x4e2a12, GOLD = 0xffc21a, INK = 0x1d2230, NAVY = 0x2a3142,
  YEL = 0xffd23b, WHITE = 0xf7f4ee, RED = 0xe3141b, STEEL = 0xc9d0d8, TINT = 0xffffff;

const _c = new THREE.Color();
function part(geo, color, { x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1, t = 0 } = {}) {
  let g = geo.index ? geo.toNonIndexed() : geo;
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
  g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz)));
  const n = g.attributes.position.count, col = new Float32Array(n * 3), tin = new Float32Array(n).fill(t);
  _c.setHex(color); for (let i = 0; i < n; i++) col.set([_c.r, _c.g, _c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('lootTint', new THREE.BufferAttribute(tin, 1));
  return g;
}
const box = (w, h, d, color, o = {}) => part(new THREE.BoxGeometry(w, h, d), color, o);
const cyl = (r0, r1, h, seg, color, o = {}) => part(new THREE.CylinderGeometry(r0, r1, h, seg), color, o);
// half cylinder along X (a chest lid): width w, depth d, height h, sitting on y
const halfCyl = (w, d, h, y, color, o = {}) => part(new THREE.CylinderGeometry(0.5, 0.5, w, 7, 1, false, Math.PI, Math.PI), color, { rz: -Math.PI / 2, sy: h * 2, sz: d, y, ...o });
function merge(list) { const g = mergeGeometries(list, false); g.computeVertexNormals(); g.computeBoundingSphere(); return g; }

function chestParts(open) {
  const W = 1.2, D = 0.8, H = 0.55, L = [
    box(W, H, D, WOOD, { y: H / 2 }),
    box(W + 0.06, 0.08, D + 0.06, WOOD_D, { y: 0.04 }),                            // plinth
    box(W + 0.04, 0.035, D + 0.02, WOOD_D, { y: 0.28 }),                           // plank line
    box(W + 0.06, 0.07, D + 0.06, GOLD, { y: H }),                                 // rim
    box(0.1, H + 0.02, D + 0.05, GOLD, { x: -0.4, y: H / 2 }), box(0.1, H + 0.02, D + 0.05, GOLD, { x: 0.4, y: H / 2 }),
    box(0.08, 0.1, 0.08, GOLD, { x: -0.6, y: 0.05, z: 0.4 }), box(0.08, 0.1, 0.08, GOLD, { x: 0.6, y: 0.05, z: 0.4 }),   // feet
    box(0.08, 0.1, 0.08, GOLD, { x: -0.6, y: 0.05, z: -0.4 }), box(0.08, 0.1, 0.08, GOLD, { x: 0.6, y: 0.05, z: -0.4 }),
  ];
  const lid = [
    halfCyl(W, D, 0.32, 0, WOOD_L), box(W, 0.03, D, WOOD_D, { y: 0.015 }),             // lid + its flat underside
    halfCyl(0.1, D + 0.05, 0.345, 0, GOLD, { x: -0.4 }), halfCyl(0.1, D + 0.05, 0.345, 0, GOLD, { x: 0.4 }),
    halfCyl(0.16, D + 0.04, 0.34, 0, TINT, { t: 1 }),                               // rarity strip over the top
  ];
  if (!open) {
    L.push(...lid.map(g => g.translate(0, H, 0)));
    L.push(box(0.26, 0.3, 0.06, GOLD, { y: H - 0.02, z: D / 2 + 0.03 }), box(0.13, 0.13, 0.05, TINT, { y: H, z: D / 2 + 0.07, rz: Math.PI / 4, t: 1 }));   // lock + gem
  } else {
    const hinge = new THREE.Matrix4().makeTranslation(0, H, -D / 2).multiply(new THREE.Matrix4().makeRotationX(-1.95)).multiply(new THREE.Matrix4().makeTranslation(0, 0, D / 2));
    L.push(...lid.map(g => g.applyMatrix4(hinge)));
    L.push(box(W - 0.1, 0.02, D - 0.1, 0x24140a, { y: H + 0.03 }), box(0.26, 0.2, 0.06, GOLD, { y: H - 0.08, z: D / 2 + 0.03 }));   // empty inside + lock plate
  }
  return merge(L);
}

function deathBox() {
  const W = 1.0, D = 0.72, H = 0.6, L = [
    box(W, H, D, NAVY, { y: H / 2 }),
    box(W + 0.06, 0.12, D + 0.06, TINT, { y: H + 0.04, t: 1 }),                     // lid
    box(W + 0.02, 0.1, D + 0.02, TINT, { y: 0.3, t: 1 }),                           // side stripe
    box(0.05, 0.07, 0.3, INK, { x: -W / 2 - 0.03, y: 0.42 }), box(0.05, 0.07, 0.3, INK, { x: W / 2 + 0.03, y: 0.42 }),   // handles
    box(0.16, 0.12, 0.04, STEEL, { y: H - 0.04, z: D / 2 + 0.02 }),                 // latch
  ];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) L.push(box(0.11, H + 0.04, 0.11, YEL, { x: sx * W / 2, y: H / 2, z: sz * D / 2 }));
  L.push(cyl(0.025, 0.025, 1.1, 5, STEEL, { x: W / 2 - 0.1, y: H + 0.6, z: -D / 2 + 0.1 }));                                     // flag pole
  L.push(part(new THREE.ExtrudeGeometry(new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(0.42, 0.14), new THREE.Vector2(0, 0.28)]), { depth: 0.03, bevelEnabled: false }), TINT, { x: W / 2 - 0.1, y: H + 0.84, z: -D / 2 + 0.085, t: 1 }));   // flag
  return merge(L);
}

const pad = () => [cyl(0.46, 0.5, 0.08, 6, TINT, { y: 0.04, t: 1 }), cyl(0.36, 0.36, 0.09, 6, NAVY, { y: 0.045 }), cyl(0.3, 0.3, 0.095, 6, TINT, { y: 0.05, t: 1 })];

// floor gun: the game's real weapon model (models/weapons/<id>.glb) spinning over a rarity pad.
// The model is baked once per gun id: centred, barrel level, ~1 m long, floating 0.45 m up. One draw call per gun id.
function gunGeometry(scene) {
  scene.updateMatrixWorld(true); const list = [], inv = scene.matrixWorld.clone().invert(), rel = new THREE.Matrix4();
  scene.traverse(o => { if (!o.isMesh) return; const g = o.geometry.clone().applyMatrix4(rel.multiplyMatrices(inv, o.matrixWorld)); for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k); list.push(g.index ? g.toNonIndexed() : g); });
  const g = mergeGeometries(list, false); g.computeBoundingBox();
  const bb = g.boundingBox, len = Math.max(bb.max.z - bb.min.z, 2.4 * (bb.max.y - bb.min.y), 0.01), k = Math.min(1.1 / len, 3.2);   // long or chunky guns end up a similar size
  g.translate(-(bb.min.x + bb.max.x) / 2, -(bb.min.y + bb.max.y) / 2, -(bb.min.z + bb.max.z) / 2).rotateY(Math.PI / 2).scale(k, k, k).translate(0, 0.62, 0);
  g.computeBoundingSphere(); return g;
}
function gunMaterial(scene) {
  let src = null; scene.traverse(o => { if (o.isMesh && !src) src = Array.isArray(o.material) ? o.material[0] : o.material; });
  const m = new THREE.MeshToonMaterial({ color: src?.color?.clone() ?? new THREE.Color(0xffffff), map: src?.map ?? null, gradientMap: toonGradient() });
  return lootPatch(m, true, false);
}

function medkit() {
  const y = 0.32, H = 0.36, L = [...pad(),
    box(0.56, H, 0.38, WHITE, { y: y + H / 2 }),
    box(0.57, 0.03, 0.39, 0xb9bec8, { y: y + H - 0.08 }),                             // lid seam
    box(0.05, 0.08, 0.05, INK, { x: -0.1, y: y + H + 0.04 }), box(0.05, 0.08, 0.05, INK, { x: 0.1, y: y + H + 0.04 }), box(0.26, 0.04, 0.05, INK, { y: y + H + 0.08 }),   // handle
  ];
  for (const s of [-1, 1]) L.push(box(0.24, 0.07, 0.02, RED, { y: y + H / 2, z: s * 0.2 }), box(0.07, 0.24, 0.02, RED, { y: y + H / 2, z: s * 0.2 }));   // crosses front/back
  L.push(box(0.2, 0.02, 0.06, RED, { y: y + H + 0.005, z: 0.1 }), box(0.06, 0.02, 0.2, RED, { y: y + H + 0.005, z: 0.1, x: 0 }));
  return merge(L);
}

function shieldShape(k) {
  const s = new THREE.Shape(); const p = [[-0.27, 0.6], [0, 0.67], [0.27, 0.6], [0.25, 0.26], [0, 0], [-0.25, 0.26]];
  s.moveTo(p[0][0] * k, p[0][1] * k); for (const q of p.slice(1)) s.lineTo(q[0] * k, q[1] * k); return s;
}
function shield() {
  const y = 0.25, L = [...pad(),
    part(new THREE.ExtrudeGeometry(shieldShape(1), { depth: 0.1, bevelEnabled: false }), TINT, { y, z: -0.05, t: 1 }),
    part(new THREE.ExtrudeGeometry(shieldShape(0.62), { depth: 0.14, bevelEnabled: false }), WHITE, { y: y + 0.12, z: -0.07 }),
    part(new THREE.ExtrudeGeometry(shieldShape(0.36), { depth: 0.18, bevelEnabled: false }), TINT, { y: y + 0.2, z: -0.09, t: 1 }),
  ];
  return merge(L);
}

export const LOOT_TIME = { value: 0 };
// shader patch: `tint` = parts with lootTint take the instance colour; `spin` = the model turns and bobs (phase from the instance position)
function lootPatch(m, spin, tint) {
  m.onBeforeCompile = sh => {
    sh.uniforms.lootT = LOOT_TIME;
    const turn = spin ? `float lph = instanceMatrix[3].x * 0.37 + instanceMatrix[3].z * 0.53, la = lootT * 1.6 + lph, lc = cos(la), ls = sin(la);` : '';
    let v = (tint ? 'attribute float lootTint;\n' : '') + 'uniform float lootT;\n' + sh.vertexShader;
    if (tint) v = v.replace('#include <color_vertex>', THREE.ShaderChunk.color_vertex.replace('vColor.xyz *= instanceColor.xyz;', 'vColor.xyz *= mix(vec3(1.0), instanceColor.xyz, lootTint);'));
    sh.vertexShader = v
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${turn}${spin ? 'objectNormal.xz = mat2(lc, -ls, ls, lc) * objectNormal.xz;' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${spin ? 'if (position.y > 0.12) { transformed.xz = mat2(lc, -ls, ls, lc) * transformed.xz; transformed.y += sin(lootT * 2.2 + lph) * 0.06; }' : ''}`);
  };
  m.customProgramCacheKey = () => 'loot' + (spin ? 1 : 0) + (tint ? 1 : 0);
  m.userData.noToon = true;
  return m;
}
const lootMat = spin => lootPatch(new THREE.MeshToonMaterial({ color: 0xffffff, vertexColors: true, gradientMap: toonGradient() }), spin, true);

// chest footprint (local, before the instance's quarter-turn): for colliders
export const CHEST_HALF = [0.66, 0.46], CHEST_H = 0.9;

// { chest, open, box, pad, med, armor, 'g:<id>' } -> InstancedMesh with `cap[kind]` instances (all hidden: scale 0).
// cap.guns = { id: count }, guns = { id: weapon scene }
export function lootMeshes(cap, guns = {}) {
  const geo = { chest: chestParts(false), open: chestParts(true), box: deathBox(), pad: merge(pad()), med: medkit(), armor: shield() };
  const still = lootMat(false), spin = lootMat(true), out = {}, M = new THREE.Matrix4().makeScale(0, 0, 0), C = new THREE.Color(0xffffff);
  for (const k of Object.keys(geo)) {
    const n = Math.max(1, cap[k] | 0), m = new THREE.InstancedMesh(geo[k], k === 'med' || k === 'armor' ? spin : still, n);
    for (let i = 0; i < n; i++) { m.setMatrixAt(i, M); m.setColorAt(i, C); }
    m.frustumCulled = false; m.name = 'loot_' + k; out[k] = m;
  }
  for (const [id, n] of Object.entries(cap.guns || {})) {
    if (!guns[id] || !n) continue;
    const m = new THREE.InstancedMesh(gunGeometry(guns[id]), gunMaterial(guns[id]), n);
    for (let i = 0; i < n; i++) m.setMatrixAt(i, M);
    m.frustumCulled = false; m.name = 'loot_g_' + id; out['g:' + id] = m;
  }
  return out;
}

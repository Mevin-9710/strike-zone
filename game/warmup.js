// Warm-up range (no-bots online build): pop-up targets on a real arena while the game waits for a second player.
// Targets are Blastline bullseyes on steel posts: a hit knocks them down, they spring back up. Some slide on a rail.
// createRange(THREE, scene, world, { spawn, face }) -> { hitTest(o, dir, maxT), hit(h), update(dt), dispose(), n }
// Allocation-free per frame (update / hitTest reuse their scratch objects).

const YEL = 0xffd23b, INK = 0x15171c, RED = 0xdc2a34, WHITE = 0xf4f1e8, STEEL = 0x59606e, CYAN = 0x29d3ff;
const R = 0.5;                                     // board radius (m)
const LANES = [[9, -1.4], [14, 1.9], [20, -2.6], [27, 2.4], [35, 0]];   // [distance m, sideways m] from the spawn, down the arena
const DOWN = -1.45, UP_AFTER = 2.2;                // knocked-down angle (rad, falls backwards) and seconds until it rises

function signTex(THREE, text) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 96; const x = c.getContext('2d');
  x.fillStyle = '#15171c'; x.beginPath(); x.moveTo(18, 6); x.lineTo(250, 6); x.lineTo(238, 90); x.lineTo(6, 90); x.closePath(); x.fill();
  x.fillStyle = '#ffd23b'; x.fillRect(18, 78, 220, 6);
  x.font = '800 62px "Barlow Condensed", Oswald, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#fff'; x.fillText(text, 128, 46);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

let A = null;                                       // shared geometry + materials: made once, reused by every warm-up (never disposed)
function assets(THREE, toonify) {
  if (A) return A;
  const disc = (r, h) => new THREE.CylinderGeometry(r, r, h, 40), M = (c, extra) => new THREE.MeshLambertMaterial({ color: c, ...extra });
  A = {
    faceGeo: [disc(R, 0.07), disc(0.39, 0.074), disc(0.31, 0.078), disc(0.19, 0.082), disc(0.085, 0.086)],
    faceMat: [M(YEL), M(INK), M(RED), M(WHITE), M(RED, { emissive: 0x3a0000 })],
    postGeo: new THREE.BoxGeometry(0.09, 1.1, 0.09), baseGeo: new THREE.BoxGeometry(0.7, 0.1, 0.46), footGeo: new THREE.BoxGeometry(0.16, 0.16, 0.16),
    railGeo: new THREE.BoxGeometry(1, 0.06, 0.14), stripeGeo: new THREE.BoxGeometry(0.72, 0.03, 0.06), signGeo: new THREE.PlaneGeometry(0.9, 0.34),
    steel: M(STEEL), ink: M(INK), yel: M(YEL), cyan: M(CYAN, { emissive: 0x0b4f63 }),
  };
  if (toonify) {                                     // the arena's banded toon look, once
    const g = new THREE.Group(); for (const m of [...A.faceMat, A.steel, A.ink, A.yel, A.cyan]) g.add(new THREE.Mesh(A.postGeo, m));
    toonify(g); const ms = g.children.map(c => c.material); A.faceMat = ms.slice(0, 5); [A.steel, A.ink, A.yel, A.cyan] = ms.slice(5);
  }
  return A;
}

export function createRange(THREE, scene, world, { spawn, face, toonify, outline }) {
  const root = new THREE.Group(); root.name = 'warmRange'; scene.add(root);
  const { faceGeo, faceMat, postGeo, baseGeo, footGeo, railGeo, stripeGeo, signGeo, steel, ink, yel, cyan } = assets(THREE, toonify), mats = [], texs = [];
  const fwd = new THREE.Vector3(face.x, 0, face.z).normalize(), side = new THREE.Vector3(-fwd.z, 0, fwd.x);
  const eye = new THREE.Vector3(spawn.x, spawn.y + 1.6, spawn.z), tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3(), down = new THREE.Vector3(0, -1, 0), UPV = new THREE.Vector3(0, 1, 0);
  const groundAt = (x, z, nearY) => {                    // floor height under (x, z): nav node close by, else a ray from above
    tmp.set(x, nearY + 0.5, z); const n = world.nearestNode(tmp);
    if (n && Math.hypot(n.pos.x - x, n.pos.z - z) < 1.2 && Math.abs(n.pos.y - nearY) < 2.5) return n.pos.y;
    tmp.set(x, nearY + 4, z); const h = world.raycast(tmp, down, 8); return h ? h.point.y : null;
  };
  const clear = (x, y, z) => { tmp2.set(x, y + 1.45, z); if (!world.lineClear(eye, tmp2)) return false; tmp2.set(x, y + 0.3, z); return !world.raycast(tmp2, UPV, 1.7); };

  const targets = [];
  function addTarget(x, y, z, { dist = 0, slide = 0 } = {}) {
    const t = { g: new THREE.Group(), pivot: new THREE.Group(), board: new THREE.Group(), ang: 0, downT: 0, hits: 0, slide, ph: Math.random() * 6, x0: x, z0: z, inv: new THREE.Matrix4() };
    t.g.position.set(x, y, z);
    t.g.rotation.y = Math.atan2(spawn.x - x, spawn.z - z);          // the bullseye looks back at the spawn
    const base = new THREE.Mesh(baseGeo, ink); base.position.y = 0.05; t.g.add(base);
    const stripe = new THREE.Mesh(stripeGeo, yel); stripe.position.set(0, 0.11, 0.2); t.g.add(stripe);
    t.g.add(t.pivot); t.pivot.position.y = 0.12;
    const post = new THREE.Mesh(postGeo, steel); post.position.y = 0.55; t.pivot.add(post);
    const foot = new THREE.Mesh(footGeo, cyan); foot.position.y = 0.06; t.pivot.add(foot);
    t.board.position.y = 1.1 + R * 0.85; t.board.rotation.x = Math.PI / 2; t.pivot.add(t.board);
    faceGeo.forEach((g, i) => { const m = new THREE.Mesh(g, faceMat[i]); t.board.add(m); });
    if (slide) { const rail = new THREE.Mesh(railGeo, steel); rail.scale.x = slide * 2 + 0.8; rail.position.y = 0.02; rail.userData.rail = 1; t.rail = rail; root.add(rail); rail.position.set(x, y + 0.02, z); rail.rotation.y = t.g.rotation.y; }
    if (dist) {
      const tex = signTex(THREE, `${dist} M`); texs.push(tex);
      const sm = new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide }); mats.push(sm);
      const s = new THREE.Mesh(signGeo, sm); s.position.set(0.62, 0.42, 0.05); s.rotation.x = -0.35; t.g.add(s);
    }
    outline?.(t.board, { thick: 0.018, force: true });
    root.add(t.g); targets.push(t); return t;
  }

  // 1. the range: five lanes straight down the arena from the spawn, each with a distance sign
  for (const [d, s0] of LANES) {
    let placed = false;
    for (const dd of [0, -2, 2, -4]) for (const s of [s0, 0, -s0, s0 * 2, -s0 * 2]) {
      if (placed) break;
      const x = spawn.x + fwd.x * (d + dd) + side.x * s, z = spawn.z + fwd.z * (d + dd) + side.z * s, y = groundAt(x, z, spawn.y);
      if (y == null || Math.abs(y - spawn.y) > 2.2 || !clear(x, y, z)) continue;
      if (targets.some(o => Math.hypot(o.x0 - x, o.z0 - z) < 3)) continue;
      addTarget(x, y, z, { dist: Math.round(d + dd), slide: d >= 20 && d < 30 ? 1.6 : 0 }); placed = true;
    }
  }
  // 2. pop-ups around the arena: nav nodes away from the spawn and from each other (explore + flick shots)
  const nodes = []; if (world.nav) for (const l of world.nav.cells.values()) for (const n of l) if (n.links.length) nodes.push(n);
  for (let i = nodes.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; const a = nodes[i]; nodes[i] = nodes[j]; nodes[j] = a; }
  let extra = 0;
  for (const n of nodes) {
    if (extra >= 7) break;
    const p = n.pos; if (Math.hypot(p.x - spawn.x, p.z - spawn.z) < 10) continue;
    if (targets.some(o => Math.hypot(o.x0 - p.x, o.z0 - p.z) < 7)) continue;
    tmp.set(p.x, p.y + 0.3, p.z); if (world.raycast(tmp, UPV, 2.2)) continue;                     // room for the board above
    addTarget(p.x, p.y, p.z); extra++;
  }

  // ray vs the boards that are up: plane of the board face, within the radius
  const o2 = new THREE.Vector3(), d2 = new THREE.Vector3(), hitOut = { t: 0, part: 'body', ring: 0, tgt: null };
  function hitTest(o, dir, maxT) {
    let best = null;
    for (const t of targets) {
      if (t.ang < -0.2) continue;
      t.inv.copy(t.board.matrixWorld).invert();
      o2.copy(o).applyMatrix4(t.inv); d2.copy(dir).transformDirection(t.inv);         // board local: the face is the y = +0.04 plane (cylinder axis = y)
      if (Math.abs(d2.y) < 1e-4) continue;
      const k = (0.045 - o2.y) / d2.y; if (k <= 0) continue;
      const hx = o2.x + d2.x * k, hz = o2.z + d2.z * k, r = Math.hypot(hx, hz); if (r > R) continue;
      const tw = k;                                                                     // no scale on the way up: local distance = world distance
      if (tw > maxT || (best && tw >= best.t)) continue;
      best = hitOut; best.t = tw; best.tgt = t; best.ring = r < 0.085 ? 3 : r < 0.19 ? 2 : r < 0.31 ? 1 : 0; best.part = r < 0.19 ? 'head' : 'body';
    }
    return best;
  }
  function hit(h) { const t = h.tgt; t.hits++; t.downT = UP_AFTER; return t; }
  function update(dt) {
    for (const t of targets) {
      if (t.downT > 0) t.downT -= dt;
      const want = t.downT > 0 ? DOWN : 0;
      t.ang += (want - t.ang) * Math.min(1, dt * (want < t.ang ? 16 : 6));
      t.pivot.rotation.x = t.ang;
      if (t.slide) {
        t.ph += dt * 0.9; const s = Math.sin(t.ph) * t.slide, sx = Math.cos(t.g.rotation.y), sz = -Math.sin(t.g.rotation.y);
        t.g.position.x = t.x0 + sx * s; t.g.position.z = t.z0 + sz * s;
      }
    }
  }
  function dispose() { scene.remove(root); for (const m of mats) m.dispose(); for (const t of texs) t.dispose(); targets.length = 0; }
  return { hitTest, hit, update, dispose, get n() { return targets.length; }, targets };
}

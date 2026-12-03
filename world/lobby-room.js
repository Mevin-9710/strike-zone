// UI v2 artboard 00: the lobby backdrop is a small storage room (shelves with boxes, an olive couch, a cork board,
// a door under a green EXIT sign, an ammo crate and a red dresser). The player's agent stands in front of the door.
// Pure Three.js boxes (no download), built once and reused. Camera drifts gently with the pointer.
import * as THREE from 'three';

export function buildLobbyRoom() {
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x1a2428);
  scene.fog = new THREE.Fog(0x1a2428, 11, 24);
  const mats = {};
  const mat = c => mats[c] || (mats[c] = new THREE.MeshStandardMaterial({ color: c, flatShading: true, roughness: 0.9, metalness: 0.05 }));
  const flat = c => new THREE.MeshBasicMaterial({ color: c });
  const add = (w, h, d, c, x, y, z, m) => {
    const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m || mat(c)); o.position.set(x, y, z);
    o.castShadow = true; o.receiveShadow = true; scene.add(o); return o;
  };
  // room shell: concrete floor with seams, teal-grey walls with a darker wainscot band
  add(22, 0.2, 14, 0x6b695c, 0, -0.1, 0);
  add(22, 5.2, 0.3, 0x33474c, 0, 2.5, -2.6);
  add(22, 1.7, 0.2, 0x43595b, 0, 0.85, -2.45);
  add(22, 0.14, 0.3, 0x2a3a3d, 0, 1.72, -2.42);
  add(0.3, 5.2, 14, 0x33474c, -7, 2.5, 3); add(0.3, 5.2, 14, 0x33474c, 7, 2.5, 3);
  add(22, 0.3, 14, 0x141c1f, 0, 5.2, 3);
  add(22, 0.14, 0.2, 0x4a5e63, 0, 4.9, -2.4);
  for (let i = -5; i <= 5; i++) add(0.04, 0.02, 14, 0x5b594e, i * 1.6, 0.01, 3);
  add(2.2, 0.14, 0.3, 0, 0.3, 5.0, -1.2, flat(0xf3fbf6));                    // ceiling lamp
  // shelves (left) with boxes and one green parcel
  for (const x of [-5.2, -2.9]) add(0.12, 4.0, 0.12, 0x0f1619, x, 2.0, -2.0);
  for (const y of [1.1, 2.0, 2.9]) add(2.4, 0.1, 0.7, 0x0f1619, -4.05, y, -2.0);
  add(0.7, 0.5, 0.5, 0xa8743f, -4.9, 1.4, -2.0); add(0.5, 0.35, 0.5, 0x7a5530, -4.2, 1.3, -2.0); add(0.55, 0.55, 0.5, 0xa8743f, -3.4, 1.45, -2.0);
  add(0.35, 0.35, 0.4, 0x7a5530, -4.8, 2.25, -2.0); add(0.3, 0.2, 0.3, 0, -4.2, 2.18, -2.0, flat(0x8fe06a)); add(0.8, 0.4, 0.5, 0xa8743f, -3.5, 2.2, -2.0);
  add(0.6, 0.5, 0.5, 0x7a5530, -4.6, 3.15, -2.0); add(0.9, 0.5, 0.5, 0xa8743f, -3.4, 3.2, -2.0);
  // couch with a cardboard box on it
  add(3.0, 0.5, 1.3, 0x4d5a3a, -3.9, 0.35, -0.2); add(3.0, 0.9, 0.35, 0x5d6c46, -3.9, 0.95, -0.72);
  add(0.35, 0.8, 1.3, 0x3d4a2e, -5.3, 0.6, -0.2); add(0.35, 0.8, 1.3, 0x3d4a2e, -2.5, 0.6, -0.2);
  add(0.8, 0.55, 0.7, 0xc98a4d, -4.3, 0.85, -0.1);
  // cork board with pinned notes
  add(1.6, 1.2, 0.1, 0x8a6a45, -1.5, 2.2, -2.4); add(1.44, 1.04, 0.05, 0xb58f5c, -1.5, 2.2, -2.34);
  for (const [x, y] of [[-1.95, 2.3], [-1.45, 2.15], [-1.0, 2.3], [-1.3, 1.8]]) add(0.34, 0.42, 0.02, 0xf2efe6, x, y, -2.3);
  // door and the EXIT sign above it
  add(1.5, 3.2, 0.12, 0x556068, 0.3, 1.6, -2.4); add(1.26, 3.0, 0.1, 0x3f4a51, 0.3, 1.5, -2.33);
  add(0.45, 0.12, 0.06, 0x171e22, 0.3, 2.45, -2.26); add(0.1, 0.1, 0.06, 0x171e22, 0.85, 1.4, -2.26);
  {
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 96; const g = cv.getContext('2d');
    g.fillStyle = '#5f8f55'; g.fillRect(0, 0, 256, 96); g.strokeStyle = '#2f4f2a'; g.lineWidth = 8; g.strokeRect(4, 4, 248, 88);
    g.fillStyle = '#e8f6dc'; g.font = '700 64px Impact, Oswald, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('EXIT', 128, 52);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.45), new THREE.MeshBasicMaterial({ map: t })); sign.position.set(0.3, 3.5, -2.2); scene.add(sign);
  }
  // ammo crate, red dresser with drawers, box beside it
  add(0.8, 0.45, 0.5, 0x7a8a3a, 2.6, 0.22, -0.4); add(0.34, 0.08, 0.5, 0x4a5522, 2.6, 0.5, -0.4);
  add(2.8, 1.2, 1.0, 0x8f4f35, 4.7, 0.6, -1.7); add(2.9, 0.14, 1.1, 0xa86146, 4.7, 1.25, -1.7);
  for (const y of [0.35, 0.78, 1.1]) { add(2.4, 0.26, 0.04, 0x6a3825, 4.7, y, -1.19); add(0.6, 0.06, 0.06, 0x1d1d1d, 4.7, y, -1.15); }
  add(0.6, 0.6, 0.6, 0x7a5530, 3.1, 0.3, -1.8);

  // light: cool fill, warm key with shadows, warm lamp glow over the agent
  scene.add(new THREE.HemisphereLight(0xbfd8d4, 0x3a3a30, 2.3));
  const sun = new THREE.DirectionalLight(0xfff1cf, 3.0); sun.position.set(2.5, 6, 5); sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024); Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 7, bottom: -3, far: 25 }); sun.shadow.bias = -0.0008;
  scene.add(sun, sun.target);
  const lamp = new THREE.PointLight(0xfff0c8, 9, 12, 2); lamp.position.set(0.3, 3.9, 0.5); scene.add(lamp);

  const cam = new THREE.PerspectiveCamera(36, 16 / 9, 0.1, 60);
  const look = new THREE.Vector3(0.3, 1.2, 0), base = new THREE.Vector3(0.3, 1.5, 8.4);
  let mx = 0, my = 0;
  addEventListener('pointermove', e => { mx = (e.clientX / innerWidth - 0.5) * 2; my = (e.clientY / innerHeight - 0.5) * 2; }, { passive: true });
  const room = {
    scene, cam, spot: new THREE.Vector3(0.3, 0, 0.2), faceYaw: -0.1, on: false,
    frame(aspect) {                               // keep the agent centred and full height on any screen shape
      cam.aspect = aspect; const narrow = aspect < 1.2, wide = aspect > 1.95;            // wide = phone landscape (artboard 29: agent fills the height)
      cam.fov = narrow ? 58 : 36; base.set(0.3, wide ? 1.15 : 1.3, narrow ? 5.6 : wide ? 4.3 : 5.8); look.y = wide ? 0.98 : 1.02;   // 3 Dec: closer, the agent fills more of the room
      cam.position.copy(base); cam.lookAt(look); cam.updateProjectionMatrix();
    },
    tick(still) {                                 // pointer parallax (mockup: camera eases toward the mouse)
      const tx = still ? base.x : base.x + mx * 0.6, ty = still ? base.y : base.y - my * 0.25;
      cam.position.x += (tx - cam.position.x) * 0.05; cam.position.y += (ty - cam.position.y) * 0.05; cam.lookAt(look);
    },
  };
  room.frame(16 / 9);
  return room;
}

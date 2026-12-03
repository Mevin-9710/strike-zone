// The real 3D agent inside a menu box (LOADOUT agent step, PROFILE card).
// A small second renderer draws the lobby preview model on a transparent canvas placed in the box;
// game.js hands it the preview root via hold() and calls render() each menu frame (never during a match).
import * as THREE from 'three';

let R = null, scene = null, cam = null, held = null, host = null, w = 0, h = 0;
const box = new THREE.Box3(), size = new THREE.Vector3(), mid = new THREE.Vector3();

function init() {
  if (R) return;
  const cv = document.createElement('canvas'); cv.className = 'agCv';
  R = new THREE.WebGLRenderer({ canvas: cv, alpha: true, antialias: true, powerPreference: 'low-power' });
  R.setClearColor(0x000000, 0);
  scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0x3a4660, 1.9));
  const key = new THREE.DirectionalLight(0xffffff, 2.4); key.position.set(2.5, 4, 4); scene.add(key);
  const rim = new THREE.DirectionalLight(0x8fd8ff, 1.2); rim.position.set(-3, 2.5, -3); scene.add(rim);
  cam = new THREE.PerspectiveCamera(26, 1, 0.1, 60);
}

export const portrait = {
  get host() { return host; },
  // Move the canvas into `el` (or take it out with null). The caller rebuilds the preview afterwards.
  attach(el) {
    if (el === host) return;
    if (held) { held.parent?.remove(held); held = null; }
    host = el || null;
    if (!host) { R?.domElement.remove(); return; }
    init(); host.prepend(R.domElement); w = h = 0;
  },
  // Take the preview root into the portrait scene and frame it head to toe. false = no box open.
  hold(root, yaw = 0.45) {
    if (!host) return false;
    held = root; root.position.set(0, 0, 0); root.rotation.set(0, yaw, 0); scene.add(root);
    root.updateMatrixWorld(true); box.setFromObject(root); box.getSize(size); box.getCenter(mid);
    const ht = Math.max(1.2, Math.min(2.6, size.y || 1.8)), top = Math.max(ht, box.max.y);
    held.userData.frame = { y: top / 2, ht: top };
    w = h = 0; return true;
  },
  // Box still on screen? (a closed panel or a hidden step has no client rects)
  visible() { return !!host && host.isConnected && host.getClientRects().length > 0; },
  render() {
    if (!host || !held) return;
    const r = host.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
    const pw = Math.max(1, Math.round(r.width * dpr)), ph = Math.max(1, Math.round(r.height * dpr));
    if (pw !== w || ph !== h) {
      w = pw; h = ph; R.setSize(pw, ph, false);
      const f = held.userData.frame, asp = pw / ph; cam.aspect = asp;
      const half = THREE.MathUtils.degToRad(cam.fov / 2), need = f.ht * 1.1 / 2;
      const dist = need / Math.tan(half) / Math.min(1, asp / 0.5);                         // head to toe with a little air (wider for very thin boxes)
      cam.position.set(0, f.y + 0.04, dist); cam.lookAt(0, f.y, 0); cam.updateProjectionMatrix();
    }
    R.render(scene, cam);
  },
};

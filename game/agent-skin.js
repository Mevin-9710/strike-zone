// UI v2 decision 4: agents wear solid team colours with a balaclava and no beards.
// Recolours an operative's texture atlas once per (texture, team) on a canvas, then swaps the mesh materials:
//   skin + hair      -> dark balaclava / gloves (eye whites stay, so the face reads as an eye slit)
//   dark gear        -> near-black
//   bright accents   -> blast yellow straps and trims
//   everything else  -> the team colour, keeping the painted shading
import * as THREE from 'three';

export const TEAM_RGB = { blue: [42, 92, 240], red: [220, 42, 52] };
const texCache = new Map(), matCache = new Map();

function recolor(img, team) {
  const W = img.width, H = img.height, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
  const id = g.getImageData(0, 0, W, H), d = id.data, [tr, tg, tb] = TEAM_RGB[team] || TEAM_RGB.blue;
  const hsv = i => {
    const r = d[i] / 255, gg = d[i + 1] / 255, b = d[i + 2] / 255, mx = Math.max(r, gg, b), mn = Math.min(r, gg, b), c = mx - mn;
    let h = 0; if (c) h = mx === r ? ((gg - b) / c + 6) % 6 : mx === gg ? (b - r) / c + 2 : (r - gg) / c + 4;
    return [h * 60, mx ? c / mx : 0, mx, 0.3 * r + 0.59 * gg + 0.11 * b, r, gg, b];
  };
  const isSkin = (h, s, v, r, gg, b) => h >= 8 && h <= 45 && s > 0.1 && s < 0.62 && v > 0.55 && r > gg && gg > b;
  // pass 1: the suit's main hue (most common saturated, non-skin hue), so bright trims in other hues read as accents
  const bins = new Float32Array(36);
  for (let i = 0; i < d.length; i += 16) { const [h, s, v, , r, gg, b] = hsv(i); if (s > 0.35 && v > 0.4 && !isSkin(h, s, v, r, gg, b)) bins[(h / 10) | 0]++; }
  let dom = 0; for (let k = 1; k < 36; k++) if (bins[k] > bins[dom]) dom = k; dom = dom * 10 + 5;
  for (let i = 0; i < d.length; i += 4) {
    const [h, s, v, lum, r, gg, b] = hsv(i), off = Math.min(Math.abs(h - dom), 360 - Math.abs(h - dom));
    let o;
    if (isSkin(h, s, v, r, gg, b)) { const k = 0.75 + lum * 0.4; o = [31 * k, 39 * k, 51 * k]; }                                       // skin -> balaclava / gloves
    else if (h >= 5 && h <= 50 && s > 0.22 && v < 0.6 && off > 25) o = [22 + lum * 30, 25 + lum * 30, 31 + lum * 30];                 // hair / brown leather -> black
    else if (v < 0.3 || (s < 0.15 && v < 0.5)) { const k = 18 + lum * 60; o = [k, k + 4, k + 10]; }                                   // dark gear
    else if (s > 0.7 && v > 0.78 && off > 40) o = [255, 210, 59];                                                                   // trims in another hue -> yellow
    else { const k = Math.min(1.25, 0.55 + lum * 0.75); o = [tr * k, tg * k, tb * k]; }                                              // suit -> team colour
    d[i] = Math.min(255, o[0]); d[i + 1] = Math.min(255, o[1]); d[i + 2] = Math.min(255, o[2]);
  }
  g.putImageData(id, 0, 0);
  return cv;
}

function teamTex(tex, team) {
  const key = tex.uuid + team; let t = texCache.get(key); if (t) return t;
  t = new THREE.CanvasTexture(recolor(tex.image, team));
  t.flipY = tex.flipY; t.colorSpace = tex.colorSpace; t.wrapS = tex.wrapS; t.wrapT = tex.wrapT; t.minFilter = tex.minFilter; t.magFilter = tex.magFilter;
  texCache.set(key, t); return t;
}

// Swap every textured material under `root` (call before toonify; materials are cached so clones share them).
export function teamSkin(root, team = 'blue') {
  root.traverse(o => {
    if (!o.isMesh || o.userData.outline || Array.isArray(o.material)) return;
    const m = o.material; if (!m?.map?.image || m.userData.team) return;
    const key = m.uuid + team; let n = matCache.get(key);
    if (!n) { n = m.clone(); n.map = teamTex(m.map, team); n.userData.team = team; matCache.set(key, n); }
    o.material = n;
  });
  return root;
}

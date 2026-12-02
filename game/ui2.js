// Blastline UI v2 helpers (Mevin's redesign, 2 Dec 2026; mockups in /mnt/project-files/design/ui-redesign-2dec).
// Icons are the exact line icons from the artboards (24x24, stroke 2), plus the coin, the gun silhouette and the box.
// Screens are laid out on a 1280x720 .b2-stage (see bl2.css) so positions can be copied from the mockups 1:1.
const P = {
  coin: '<circle cx="12" cy="12" r="10" fill="#ffc928" stroke="#000" stroke-width="2"/><circle cx="12" cy="12" r="5.5" fill="none" stroke="#b87408" stroke-width="2"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6"/><path d="M16 4.8a3.5 3.5 0 010 6.4M18 14.4c2.2.7 3.5 2.6 3.5 5.6"/>',
  star: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>',
  check: '<path d="M4 12l5 5 11-11"/>',
  lock: '<rect x="5" y="11" width="14" height="10"/><path d="M8 11V8a4 4 0 018 0v3"/>',
  skull: '<path d="M5 11a7 7 0 0114 0v3l-2 1v3H7v-3l-2-1z"/><circle cx="9.5" cy="11.5" r="1.3" fill="currentColor"/><circle cx="14.5" cy="11.5" r="1.3" fill="currentColor"/>',
  back: '<path d="M15 5l-7 7 7 7"/>', next: '<path d="M9 5l7 7-7 7"/>',
  flag: '<path d="M6 21V4M6 5h12l-3 4 3 4H6"/>',
  cross: '<circle cx="12" cy="12" r="7"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5"/>',
  edit: '<path d="M4 20l4-1 11-11-3-3L5 16z"/>',
  play: '<path d="M7 4l13 8-13 8z" fill="currentColor"/>',
  heart: '<path d="M12 20s-7-4.6-7-10a4 4 0 017-2.6A4 4 0 0119 10c0 5.4-7 10-7 10z" fill="currentColor"/>',
  ring: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/>',
  hill: '<path d="M3 19l6-10 4 6 3-4 5 8z"/>',
  gun: '<path d="M3 11h12l2-3h4v4h-4l-1 2h-3l-1 5h-3l1-5H8l-2 3H3z" fill="currentColor"/>',
  cloud: '<path d="M7 18a4 4 0 010-8 5 5 0 019-1 4 4 0 011 9z"/>',
  ff: '<path d="M4 6l7 6-7 6M12 6l7 6-7 6"/>',
  sound: '<path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16 9a4 4 0 010 6M18.5 6.5a8 8 0 010 11"/>',
  mute: '<path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M17 9l5 6M22 9l-5 6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>',
  burst: '<path d="M12 2v5M12 17v5M2 12h5M17 12h5M5 5l3.5 3.5M15.5 15.5L19 19M19 5l-3.5 3.5M8.5 15.5L5 19"/>',
  radar: '<circle cx="12" cy="12" r="2"/><path d="M7 7a7 7 0 000 10M17 7a7 7 0 010 10M4 4a11 11 0 000 16M20 4a11 11 0 010 16"/>',
  shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/>',
  ghost: '<circle cx="12" cy="8" r="3.5" stroke-dasharray="3 2"/><path d="M5 20c0-4 3-6 7-6s7 2 7 6" stroke-dasharray="3 2"/>',
  drone: '<rect x="9" y="9" width="6" height="6"/><circle cx="5" cy="5" r="2.5"/><circle cx="19" cy="5" r="2.5"/><circle cx="5" cy="19" r="2.5"/><circle cx="19" cy="19" r="2.5"/><path d="M7 7l2 2M17 7l-2 2M7 17l2-2M17 17l-2-2"/>',
  x: '<path d="M5 5l14 14M19 5L5 19"/>',
  dot: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2" fill="currentColor"/>',
  up2: '<path d="M6 14l6-6 6 6M6 19l6-6 6 6"/>',
  redo: '<path d="M20 12a8 8 0 11-3-6.2M20 4v5h-5"/>',
  pause: '<path d="M8 5v14M16 5v14" stroke-width="4"/>',
  list: '<rect x="3" y="4" width="18" height="16"/><path d="M7 9h10M7 13h10M7 17h6"/>',
  gem: '<path d="M12 2l8 7-8 13L4 9z" fill="#36d6f0" stroke="#111" stroke-width="2" stroke-linejoin="round"/>',
  video: '<rect x="3" y="5" width="18" height="14"/><path d="M10 9l5 3-5 3z" fill="currentColor"/>',
  cup: '<path d="M7 4h10v5a5 5 0 01-10 0zM7 6H4v2a3 3 0 003 3M17 6h3v2a3 3 0 01-3 3M12 14v4M8 21h8"/>',
  down: '<path d="M4 8l8 10 8-10z"/>',
  box: '<path d="M4 8l8-4 8 4v9l-8 4-8-4z"/><path d="M4 8l8 4 8-4M12 12v9"/>',
};
const FILLED = new Set(['coin', 'gem']);
/** Inline SVG icon from the mockups. */
export function ico(k, size = 22, style = '') {
  const p = P[k] || P.dot;
  return FILLED.has(k) ? `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true" style="flex:0 0 auto;${style}">${p}</svg>`
    : `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="flex:0 0 auto;${style}">${p}</svg>`;
}
/** The one gun silhouette every weapon card uses in the mockups (200x76 box). */
export function gunSvg(w = 200, fill = '#e8edf5', accent = '#ffc928') {
  return `<svg width="${w}" height="${Math.round(w * 0.38)}" viewBox="0 0 200 76" aria-hidden="true" style="flex:0 0 auto"><polygon points="6,28 120,28 128,18 168,18 174,28 196,28 196,42 170,42 164,50 146,50 140,72 120,72 126,50 60,50 52,62 30,62 36,46 6,46" fill="${fill}" stroke="#000" stroke-width="4" stroke-linejoin="round"/><rect x="132" y="22" width="30" height="5" fill="${accent}"/></svg>`;
}
export const fmt = n => Number(n || 0).toLocaleString('en-US');
/** Top-right wallet chip + optional BACK button (same on every menu screen). */
export function topRight({ coins = 0, lv = 1, back = true, backLabel = 'BACK' } = {}) {
  return `<div class="b2-tr"><div class="b2-wallet"><span class="b2-cd b2-it b2-coins">${ico('coin', 26)}<b>${fmt(coins)}</b></span><span class="b2-cd b2-it b2-lv">LV ${lv}</span></div>`
    + (back ? `<button class="b2-bt b2-br b2-back" data-act="back"><span>${ico('back', 22)}${backLabel}</span></button>` : '') + '</div>';
}
/** A full-screen v2 menu: returns the stage element, creating #id once. */
export function screen(id, extraClass = '') {
  let el = document.getElementById(id);
  if (!el) { el = document.createElement('div'); el.id = id; document.body.append(el); }
  el.className = `b2 b2-screen ${extraClass}`.trim();
  el.innerHTML = '<div class="b2-stage"></div>';
  return el.firstChild;
}
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export { esc };

/** The flat agent illustration used on the profile card (artboard 07). */
export const AGENT_SVG = '<svg width="270" height="430" viewBox="0 0 260 520" role="img" aria-label="Agent in team colours holding a rifle"><ellipse cx="130" cy="504" rx="96" ry="12" fill="#000" opacity="0.45"></ellipse><g stroke="#000" stroke-width="4" stroke-linejoin="round"><path d="M82 300L124 300L120 470L84 470Z" fill="#2a5cf0"></path><path d="M136 300L178 300L176 470L140 470Z" fill="#2a5cf0"></path><path d="M78 470L122 470L130 498L68 498Z" fill="#1b2230"></path><path d="M138 470L178 470L192 498L132 498Z" fill="#1b2230"></path><path d="M74 166L186 166L192 312L68 312Z" fill="#1f2733"></path><path d="M102 168L100 300M158 168L160 300" fill="none" stroke="#ffc928" stroke-width="6"></path><rect x="68" y="296" width="124" height="16" fill="#000"></rect><path d="M74 172L40 236L84 262L108 214Z" fill="#2a5cf0"></path><path d="M186 172L222 230L180 262L156 214Z" fill="#2a5cf0"></path><path d="M26 250L214 236L218 266L30 282Z" fill="#2c3646"></path><path d="M120 270L142 268L146 314L124 316Z" fill="#2c3646"></path><path d="M150 244L208 240" fill="none" stroke="#ffc928" stroke-width="5"></path><circle cx="62" cy="268" r="13" fill="#1b2230"></circle><circle cx="178" cy="254" r="13" fill="#1b2230"></circle><path d="M100 150L160 150L166 172L94 172Z" fill="#1f2733"></path><path d="M92 74Q130 22 168 74L172 150L88 150Z" fill="#1f2733"></path><rect x="100" y="96" width="60" height="18" fill="#fff"></rect></g></svg>';

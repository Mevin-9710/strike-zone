// First-time-user interface tour: spotlight/coach-mark overlay pointing at real UI elements, NEXT/SKIP, persisted
// 'sz_onboard_done'. game.js supplies `open` hooks (show the right panel before each step) and `onFinish(played)`.
// Usage: const tour = createOnboarding({ isTouch, open, onFinish }); tour.start({ force }); tour.active; tour.step
const KEY = 'sz_onboard_done';
export const STEPS = [                                                            // UI v2 artboards 10/11: square yellow spotlight, dark panel coach mark
  { id: 'lobby', panel: 'lobby', sel: '#lPlay', title: 'PLAY', tx: 'PLAY starts a match in the mode you picked. Pick a mode first with SELECT MODE.' },
  { id: 'mode', panel: 'lobby', sel: '#lmsBtn', title: 'SELECT MODE', tx: 'Battle Royale, Team Deathmatch, Hold the Hill, Free for All or Gun Run. Your pick sticks.' },
  { id: 'agent', panel: 'agent', sel: '#operatives', title: 'AGENT', tx: 'Choose your agent. More unlock as you level up.' },
  { id: 'loadout', panel: 'loadout', sel: '#primaries', title: 'WEAPONS', tx: 'Pick a primary and a sidearm. New guns unlock as you level up.' },
  { id: 'abilities', panel: 'loadout', sel: '#abilities', title: 'ABILITIES', tx: 'Pick two abilities: slot one (Q) and slot two (F).' },
  { id: 'charms', panel: 'shop', sel: '#charms', title: 'CHARMS', tx: 'Dress your gun with a charm. Prices are in coins, and you can swap any time.' },
  { id: 'sprays', panel: 'shop', sel: '#sprays', title: 'SPRAYS', tx: 'Sprays tag walls in a match (T, or the pen button on phone).' },
  { id: 'pass', panel: 'pass', sel: '#passTrack .pPage:not([hidden])', title: 'BATTLE PASS', tx: 'Every level pays a tier of coins, with a bonus every 5th tier.' },
  { id: 'profile', panel: 'profile', sel: '#profile .prCol', title: 'PROFILE', tx: 'Your level, wins, kills and every gun you have unlocked.' },
  { id: 'settings', panel: 'settings', sel: '#setRows .sPn', title: 'SETTINGS', tx: 'Sensitivity, sound, button size, quality. You can replay this tour from here.' },
  { id: 'deploy', panel: 'lobby', sel: '#lPlay', title: 'READY', tx: 'That is everything. Deploy when you are ready.', last: true },
];
const CSS = `
#onb{position:fixed;inset:0;z-index:70;color:#fff}
#onb .spot{position:fixed;border:4px solid #ffc928;box-shadow:0 0 0 2000px rgba(5,8,16,.8);transition:all 350ms ease-in-out;pointer-events:none}
#onb .bub{position:fixed;width:400px;zoom:var(--b2-k,1);padding:20px 24px;display:flex;flex-direction:column;gap:12px;background:linear-gradient(170deg,#1f2a44,#0b1020);border:3px solid #000;box-shadow:6px 6px 0 #000;transition:top 350ms ease-in-out,left 350ms ease-in-out}
#onb .bub.in{animation:onbIn 200ms ease-out backwards}
@keyframes onbIn{from{opacity:0;translate:0 -8px}}
#onb .hd{display:flex;justify-content:space-between;align-items:baseline}
#onb h4{margin:0;font:italic 800 40px/1.2 'Barlow Condensed',sans-serif;text-transform:uppercase;background:linear-gradient(180deg,#fff3ad 0%,#ffc928 52%,#d98a0a 100%);-webkit-background-clip:text;background-clip:text;color:transparent;filter:drop-shadow(0 3px 0 #000)}
#onb .n{font:italic 800 22px/1 'Barlow Condensed',sans-serif;color:#2dd4e4}
#onb p{margin:0;font:600 18px/1.4 'Barlow',Arial,sans-serif;font-style:normal}
#onb .r{display:flex;justify-content:space-between;margin-top:4px}
#onb button{height:38px;font-size:16px}
@media (prefers-reduced-motion:reduce){#onb .spot,#onb .bub{transition:none}#onb .bub.in{animation:none}}`;
const store = {
  get() { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } },
  set() { try { localStorage.setItem(KEY, '1'); } catch { /* blocked */ } },
};
export const onboardingDone = () => store.get();

export function createOnboarding({ open = () => {}, onFinish = () => {} } = {}) {
  let root = null, idx = 0, raf = 0;
  function mount() {
    if (!document.getElementById('onbCss')) { const s = document.createElement('style'); s.id = 'onbCss'; s.textContent = CSS; document.head.append(s); }
    root = document.createElement('div'); root.id = 'onb';
    root.className = 'b2';
    root.innerHTML = '<div class="spot"></div><div class="bub"><div class="hd"><h4></h4><span class="n"></span></div><p></p><div class="r"><button class="sk b2-bt" type="button"><span>SKIP TOUR</span></button><button class="nx b2-bt b2-by" type="button"><span></span></button></div></div>';
    root.querySelector('.sk').onclick = e => { e.stopPropagation(); finish(false); };
    root.querySelector('.nx').onclick = e => { e.stopPropagation(); api.next(); };
    root.addEventListener('touchstart', e => e.stopPropagation(), { passive: true });
    document.body.append(root);
  }
  function place() {
    if (!root) return;
    const s = STEPS[idx], el = document.querySelector(s.sel), spot = root.querySelector('.spot'), bub = root.querySelector('.bub');
    const r = el?.getBoundingClientRect();
    if (!r || !r.width) { spot.style.cssText = 'left:50%;top:50%;width:0;height:0'; }
    else { const p = 6; spot.style.left = `${r.left - p}px`; spot.style.top = `${r.top - p}px`; spot.style.width = `${r.width + p * 2}px`; spot.style.height = `${Math.min(r.height, innerHeight * 0.8) + p * 2}px`; }
    const z = parseFloat(getComputedStyle(bub).zoom) || 1, b = bub.getBoundingClientRect(), H = innerHeight, Wd = innerWidth, g = 24;
    const bw = b.width, bh = b.height;                                            // (zoomed size; style.top/left are in unzoomed px, so divide by z below)
    let top, left;
    if (r && r.width) {
      if (r.right + g + bw < Wd - 8) { left = r.right + g; top = r.top + (r.height - bh) / 2; }          // beside the target (artboard 11)
      else if (r.left - g - bw > 8) { left = r.left - g - bw; top = r.top + (r.height - bh) / 2; }
      else { left = r.left + r.width / 2 - bw / 2; top = r.top - g - bh > 8 ? r.top - g - bh : r.bottom + g; }   // above / below (artboard 10)
    } else { left = (Wd - bw) / 2; top = (H - bh) / 2; }
    top = Math.max(8, Math.min(H - bh - 8, top)); left = Math.max(8, Math.min(Wd - bw - 8, left));
    bub.style.top = `${top / z}px`; bub.style.left = `${left / z}px`;
  }
  function loop() { place(); raf = requestAnimationFrame(loop); }
  function enter(i) {
    idx = i; const s = STEPS[i];
    try { open(s.panel, s.id); } catch (e) { console.warn('onboarding open', e); }
    const el = document.querySelector(s.sel);
    if (!s.last && (!el || !el.getClientRects().length)) { enter(i + 1); return; }   // e.g. operative step hidden until a 2nd unlock
    root.querySelector('h4').textContent = s.title; root.querySelector('p').textContent = s.tx;
    root.querySelector('.n').textContent = `${i + 1}/${STEPS.length}`;
    const ic = s.last ? '<path d="M7 4l13 8-13 8z" fill="currentColor"/>' : '<path d="M9 5l7 7-7 7"/>';
    root.querySelector('.nx span').innerHTML = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ic}</svg>${s.last ? 'DEPLOY' : 'NEXT'}`;
    const bub = root.querySelector('.bub'); bub.classList.remove('in'); void bub.offsetWidth; bub.classList.add('in');
    el?.scrollIntoView?.({ block: 'nearest' });
    place();
  }
  function finish(played) {
    if (!api.active) return;
    api.active = false; store.set(); cancelAnimationFrame(raf); root?.remove(); root = null;
    try { onFinish(played); } catch (e) { console.warn('onboarding finish', e); }
  }
  const api = {
    active: false,
    start({ force = false } = {}) {
      if (api.active) return true; if (!force && store.get()) return false;
      root?.remove(); mount(); api.active = true; enter(0); loop(); return true;
    },
    next() { if (!api.active) return; if (STEPS[idx].last) finish(true); else enter(idx + 1); },
    skip() { finish(false); },
    get step() { return api.active ? STEPS[idx].id : null; },
    get target() { return api.active ? STEPS[idx].sel : null; },
  };
  return api;
}

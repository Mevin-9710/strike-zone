// in-page camera bot for net BR: aim at nearest visible foe, walk toward it, fire when lined up
window.__bot = { on: false, t: 0 };
window.__sees = (e) => { const g = window.__game, P = g.player, a = P.pos.clone(), b = e.pos.clone(); a.y += 1.6; b.y += 1.3; return g.world.lineClear(a, b); };
window.__botTick = (dt) => {
  const b = window.__bot, g = window.__game; if (!b.on) return; b.t += dt; const P = g.player; if (!P.alive) return;
  let best = null, bd = 1e9, seen = false;
  for (const e of g.enemies) if (e.alive && !(e._gl?.visible) && e.root.rotation.x < 0.5 && Math.abs(e.pos.y - P.pos.y) < 10) { const v = window.__sees(e), d = e.pos.distanceTo(P.pos) - (v ? 1000 : 0); if (d < bd) { bd = d; best = e; seen = v; } }
  if (!best) { g.mouse('l', false); g.key('KeyW', true); return; }
  bd = best.pos.distanceTo(P.pos); b.tgt = best;
  const tx = best.pos.x, ty = best.pos.y + 1.3, tz = best.pos.z, ey = P.pos.y + 1.6;
  const wy = Math.atan2(-(tx - P.pos.x), -(tz - P.pos.z)), wp = Math.atan2(ty - ey, Math.hypot(tx - P.pos.x, tz - P.pos.z));
  let dy = wy - P.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); const k = 1 - Math.exp(-dt * 12);
  P.yaw += dy * k; P.pitch += (wp - P.pitch) * k;
  const aim = Math.abs(dy) < 0.08 && Math.abs(wp - P.pitch) < 0.08 && bd < 45; g.mouse('l', aim && (/lance|kestrel|grinder|hailstorm/.test(g.br?.slots?.[0] || '') || Math.floor(b.t * 7) % 2 === 0));
  g.key('KeyW', bd > 16 || !seen); g.key('KeyA', seen && Math.sin(b.t * 1.3) > 0.7); g.key('KeyD', seen && Math.sin(b.t * 1.3) < -0.7);
};
// move the camera player next to a grounded foe in clear sight (a cut in the edit)
window.__engage = (dmin = 10, dmax = 16) => {
  const g = window.__game, P = g.player, W = g.world;
  const foes = g.enemies.filter(e => e.alive && !(e._gl?.visible) && e.root.rotation.x < 0.5 && e.pos.y < 40).sort((a, b) => a.pos.distanceTo(P.pos) - b.pos.distanceTo(P.pos));
  for (const e of foes.slice(0, 8)) for (let k = 0; k < 16; k++) {
    const a = k / 16 * Math.PI * 2 + Math.random() * 0.3, d = dmin + Math.random() * (dmax - dmin);
    const p = e.pos.clone(); p.x += Math.sin(a) * d; p.z += Math.cos(a) * d;
    const n = W.nearestNode(p); if (!n) continue; const q = n.pos, dd = Math.hypot(q.x - e.pos.x, q.z - e.pos.z);
    if (dd < dmin - 2 || dd > dmax + 3 || Math.abs(q.y - e.pos.y) > 4) continue;
    const A = q.clone(); A.y += 1.6; const B = e.pos.clone(); B.y += 1.3; if (!W.lineClear(A, B)) continue;
    g.teleport(q.x, q.y + 0.05, q.z);
    P.yaw = Math.atan2(-(e.pos.x - q.x), -(e.pos.z - q.z)) + 0.35; P.pitch = 0;
    window.__bot.t = 0; return { foe: e.nid, d: +dd.toFixed(1), at: [q.x, q.y, q.z].map(v => +v.toFixed(1)) };
  }
  return null;
};

// Blastline online server: rooms, bot fill, server-checked hits, scores and the match clock.
// One Node process, plain WebSocket + JSON. See server/README.md for running it on a VPS.
//
// Authority split (phase 1):
//   server  - who is in the room, teams, HP of everyone (players and bots), kills, scores, the clock, Hold the Hill scoring
//   clients - their own movement and aim; a client says "I hit X for N" and the server checks it is believable
//   host    - one client per room (the longest-connected player) also runs the bot AI and streams bot positions;
//             when it leaves, the next player takes the bots over
import { WebSocketServer } from 'ws';
import http from 'node:http';
import { losOk as losMap } from './los.mjs';

const PORT = Number(process.env.PORT || 8787);
const GUN_LADDER = ['ar7_lance', 'kestrel_bp', 'grinder_lmg', 'warden_br', 'hailstorm_mg', 'bulldog_r6', 'longshot_bolt', 'javelin_amr', 'harrow_45', 'vex_p9'];   // mirrors game.js GUN_LADDER
const VERSION = 2;                                     // protocol version: clients with another version are refused
const TICK = Number(process.env.SNAP_HZ || 15);         // ticks (and snapshots) per second
const MODES = {
  tdm: { size: 8, time: 300, target: 40 },             // 4 v 4, first team to 40 kills or most kills after 5 min
  hill: { size: 8, time: 300, target: 100 },           // 4 v 4, first team to 100 hill points
  br: { size: Number(process.env.BR_SIZE || 50), time: 720, target: 0, br: true },   // battle royale on Island Ring: everyone for themselves, no respawns, last one standing
  ffa: { size: 8, time: 300, target: 20, solo: true },  // free for all: 8 players, everyone for themselves, first to 20 kills or most kills after 5 min
  gun: { size: 8, time: 300, target: GUN_LADDER.length, solo: true },   // Gun Run: free for all, every kill moves you to the next gun, a kill with the last gun wins
};
// battle royale zone: starts over the whole island, each phase waits, then shrinks to a smaller circle inside the last one
const BR_C = 116, BR_R0 = 330, BR_DROP = Number(process.env.BR_DROP || 40);
const BR_DMG = Number(process.env.BR_DMG || 1);                   // BR: hits do the same damage as Team Deathmatch (4 rifle body hits from 100 HP, like TDM)
const BR_BLAST_RANGE = 60;                                              // BR: splash (barrels) only near the shooter
const BR_AR_MAX = 50, BR_AR_SOAK = 0.5;                                 // BR shield: at most 50, takes half of each hit until gone (a full shield adds ~2 rifle hits)
const DROP_I0 = 1000;                                                   // BR death boxes: loot indices from here (the seeded floor loot and chests are below)   // island centre/radius; humans can still join for BR_DROP s
const ZONE = (process.env.ZONE_FAST ? [[8, 8, 110, 6], [6, 6, 70, 8], [6, 6, 40, 10], [5, 5, 18, 14], [5, 5, 3, 20]]
  : [[100, 70, 200, 1], [70, 55, 120, 2], [50, 45, 70, 4], [40, 35, 40, 6], [30, 30, 18, 9], [25, 25, 3, 14]]);   // [wait s, shrink s, radius m, damage/s outside]: island 456 m (Dec 2026), storm starts at 330 m, last circle closes at ~9.6 min of the 12-min round
const BR_MAP = 4;                                      // map index the client reads as Island Ring
if (process.env.ROUND_TIME) for (const m of Object.values(MODES)) m.time = Number(process.env.ROUND_TIME);   // tests: short rounds
const MAPS = 4;                                        // the four Blastline arenas (world/dm-maps.js order)
const END_PAUSE = Number(process.env.END_PAUSE || 12);                                  // seconds on the end screen before the same room starts the next round
const NB_MIN = Number(process.env.NB_MIN || 2);     // no-bots rooms (the CrazyGames build): a round starts once this many real players are in
const JOIN_CUTOFF = 45;                                // a new player is not put into a round with less than this many seconds left
const HILL = { radius: 5, rate: 1 };
const BOT_NAMES = ['VIPER', 'ROOK', 'GHOST', 'NOMAD', 'HEX', 'BRAVO', 'KILO', 'RAZOR', 'SABLE', 'ONYX', 'WRAITH', 'JINX', 'FLINT', 'MANTIS', 'COBALT', 'EMBER'];
// weapon table for hit checks (mirrors game/weapons.js: rpm, body damage, headshot multiplier, range)
const WPN = {
  vex_p9: [420, 26, 3, 60], harrow_45: [320, 38, 3, 60], bulldog_r6: [130, 64, 2.5, 80], ar7_lance: [620, 28, 3, 120],
  kestrel_bp: [760, 24, 3, 100], warden_br: [380, 44, 2.6, 140], grinder_lmg: [680, 26, 2.5, 110], hailstorm_mg: [900, 20, 2.5, 90],
  longshot_bolt: [48, 110, 2.5, 250], javelin_amr: [40, 150, 2, 300], blast: [900, 200, 2, 400],   // blast: airstrike + barrels
};
const DMG_SLACK = 2.2;                                 // upgrades (+dmg) and the overdrive streak reward (x1.6) sit inside this
const RANGE_SLACK = 1.35;                              // positions are up to ~150 ms old
const SPAWN_PROTECT = 2.5;                             // seconds of no damage after a respawn
const BOT_MAX_HIT = 60, BOT_MIN_GAP = 0.08;            // bots: per-hit cap and min seconds between hits
// capacity. LOAD_MAX: the CPU budget in load units (100 ~ 10% of one fast cloud core: a BR human costs ~1, a TDM / Hill human ~0.5,
// a bot ~0.15; measured with server/loadtest.mjs). Render free (0.1 CPU): 90 (its load test: 2 full BRs = ~100 units ran at 14.5 Hz). Past the budget a BR player takes over a bot in a
// running BR (zone phase <= TAKE_PH, someone still to fight), else goes to Team Deathmatch, else is told the servers are full.
// Without LOAD_MAX: at most MAX_BR battle royales (default 2), MAX_PLAYERS: refuse past this many players (0: no cap).
const LOAD_MAX = Number(process.env.LOAD_MAX || (process.env.RENDER ? 90 : 0)), MAX_BR = Number(process.env.MAX_BR || (LOAD_MAX ? 8 : 2)), MAX_PLAYERS = Number(process.env.MAX_PLAYERS || 0), TAKE_PH = 1, TAKE_MIN_ALIVE = 8;
const COST_BR = 1, COST_HUM = 0.5, COST_BOT = 0.15;

let nextId = 1, nextRoom = 1;
const rooms = new Map();
const now = () => performance.now() / 1000;
const clean = s => String(s || '').replace(/[^\w .\-]/g, '').trim().slice(0, 16);
const outBy = {};                                                                      // bytes sent per message type (GET /stats)
// Messages wait in a per-socket queue and go out once per tick together with the snapshot, as ONE WebSocket frame (and so one
// TCP packet): every packet costs ~70 bytes of TCP/IP + TLS + WebSocket headers, and one frame compresses better.
// Bundle layout: u8 9, then per message: u16 length, u8 kind (0 JSON text, 1 binary), bytes.
const pending = new Set();
function queue(ws, data) { if (ws.readyState !== 1) return; (ws.q || (ws.q = [])).push(data); pending.add(ws); }
function flush(ws, snap) {
  if (ws.readyState !== 1) { ws.q = null; return; }
  const q = ws.q || [];
  if (!q.length) { if (snap) { ws.send(snap); stats.packets++; } return; }
  if (q.length === 1 && !snap) { ws.send(q[0]); q.length = 0; stats.packets++; return; }
  const parts = []; let len = 1;
  for (const d of q) { const b = typeof d === 'string' ? Buffer.from(d) : d; parts.push(b, typeof d === 'string' ? 0 : 1); len += 3 + b.length; }
  if (snap) { parts.push(snap, 1); len += 3 + snap.length; }
  const out = Buffer.allocUnsafe(len); out[0] = 9; let k = 1;
  for (let i = 0; i < parts.length; i += 2) { const b = parts[i]; out.writeUInt16LE(b.length, k); out[k + 2] = parts[i + 1]; b.copy(out, k + 3); k += 3 + b.length; }
  q.length = 0; ws.send(out); stats.packets++;
}
const send = (ws, m, now_) => {
  if (ws.readyState !== 1) return; const s = typeof m === 'string' ? m : JSON.stringify(m);
  if (now_) ws.send(s); else queue(ws, s);
  const t = s.charCodeAt(5) === 34 ? s.slice(6, s.indexOf('"', 6)) : '?'; outBy[t] = (outBy[t] || 0) + s.length;   // '{"t":"xx"'
};
const pub = e => ({ id: e.id, sl: e.sl, bot: e.bot, team: e.team, name: e.name, alive: e.alive, hp: e.hp, ar: e.ar || 0, k: e.k, d: e.d, p: e.p, yaw: e.yaw });

// ---------- rooms ----------
function takeSlot(r) { for (let i = 0; i < 255; i++) if (!r.slots.has(i)) { r.slots.add(i); return i; } return 255; }   // room-local id used in snapshots (1 byte)
function makeRoom(mode, priv = false, nb = false) {
  const r = { id: (nextRoom++).toString(36) + Math.random().toString(36).slice(2, 6), mode, cfg: MODES[mode], priv, nb, ents: new Map(), host: 0,
    state: nb ? 'wait' : 'play', map: mode === 'br' ? BR_MAP : (Math.random() * MAPS) | 0, t0: now(), clock: MODES[mode].time, score: { A: 0, B: 0 }, endT: 0, hill: null, hillOwn: '', hillAcc: 0, botSeq: 0, round: 1, slots: new Set() };
  if (mode === 'br') brReset(r);
  rooms.set(r.id, r); fill(r); return r;
}
const humans = r => [...r.ents.values()].filter(e => !e.bot);
const teamOf = (r, t) => [...r.ents.values()].filter(e => e.team === t);
const per = r => r.cfg.size / 2;
function broadcast(r, m, except = 0) { const s = JSON.stringify(m); for (const e of r.ents.values()) if (!e.bot && e.id !== except) send(e.ws, s); }
const isBr = r => r.mode === 'br';
const solo = r => isBr(r) || !!r.cfg.solo;                                          // everyone for themselves: each player is their own team
const brOpen = r => isBr(r) && r.state === 'play' && now() - r.t0 < BR_DROP;        // the drop window: humans may still join, bots still fill
const aliveN = r => [...r.ents.values()].filter(e => e.alive || (!e.bot && !e.spawned && r.state === 'play')).length;
function brReset(r) {                                                                  // new BR round: zone over the whole island, loot untaken, fresh seed
  Object.assign(r, { zone: { ph: -1, c: [BR_C, BR_C], r: BR_R0, from: [BR_C, BR_C, BR_R0], to: [BR_C, BR_C, BR_R0], t0: now(), t1: now(), dps: 0, next: now() + ZONE[0][0] },
    taken: new Set(), seed: (Math.random() * 1e9) | 0, out: 0, drops: [], dropN: 0 });
}
function brZone(r, t, dt) {
  const z = r.zone, hum = humans(r).some(e => e.alive || !e.spawned), speed = hum ? 1 : 4;   // nobody human left alive: the bots finish quickly
  if (z.ph < ZONE.length - 1 && t >= z.next) {                                        // next phase: pick a new circle inside the current one
    z.ph++; const [, sh, rad, dps] = ZONE[z.ph], a = Math.random() * Math.PI * 2, off = Math.random() * Math.max(0, z.to[2] - rad);
    z.from = [z.c[0], z.c[1], z.r]; z.to = [z.to[0] + Math.cos(a) * off, z.to[1] + Math.sin(a) * off, rad]; z.t0 = t; z.t1 = t + sh / speed; z.dps = dps;
    z.next = z.t1 + (ZONE[z.ph + 1] ? ZONE[z.ph + 1][0] / speed : 1e9);
    broadcast(r, { t: 'zone', ph: z.ph, from: z.from.map(v => +v.toFixed(1)), to: z.to.map(v => +v.toFixed(1)), sh: +(z.t1 - t).toFixed(2), nx: +Math.min(9999, z.next - t).toFixed(2), dps });
  }
  const k = z.t1 > z.t0 ? Math.min(1, Math.max(0, (t - z.t0) / (z.t1 - z.t0))) : 1;
  z.c = [z.from[0] + (z.to[0] - z.from[0]) * k, z.from[1] + (z.to[1] - z.from[1]) * k]; z.r = z.from[2] + (z.to[2] - z.from[2]) * k;
  if (z.ph < 0) return;
  for (const e of r.ents.values()) {                                                   // outside the circle: damage every second, credited to the zone
    if (!e.alive) continue;
    if ((e.p[0] - z.c[0]) ** 2 + (e.p[2] - z.c[1]) ** 2 <= z.r * z.r || e.p[1] < -20) { e.zAcc = 0; continue; }
    e.zAcc = (e.zAcc || 0) + dt * z.dps; if (e.zAcc < 1 && e.hp > e.zAcc) continue;
    const d = Math.min(e.hp, Math.floor(e.zAcc) || e.zAcc); e.zAcc -= d; e.hp = Math.max(0, e.hp - d);
    sendDmg(r, { t: 'dmg', s: 0, v: e.id, d: Math.round(d), hp: Math.round(e.hp), hd: false, z: 1, ar: Math.round(e.ar || 0) }, e, null);
    if (e.hp <= 0) kill(r, null, e, false);
  }
}
function addBot(r, team, like) {
  const used = new Set([...r.ents.values()].map(e => e.name)); let name = BOT_NAMES[r.botSeq++ % BOT_NAMES.length] + ' [BOT]';
  if (used.has(name)) name = BOT_NAMES[(Math.random() * BOT_NAMES.length) | 0] + (r.botSeq % 10) + ' [BOT]';
  if (solo(r)) team = 'p' + nextId;                                                 // battle royale / free for all / Gun Run: everyone is their own team
  const e = { id: nextId++, bot: true, team, name, alive: true, hp: 100, ar: 0, k: 0, d: 0, p: [0, -50, 0], yaw: 0, sp: 0, pi: 0, spawnT: now(), hitLog: [], lastHit: 0 };
  if (like) { e.p = like.p; e.hp = like.hp; e.ar = like.ar; e.k = like.k || 0; }
  e.sl = takeSlot(r); r.ents.set(e.id, e); broadcast(r, { t: 'add', e: pub(e) }); return e;
}
function removeEnt(r, e) { for (const o of r.ents.values()) o.seen?.delete(e.id); r.ents.delete(e.id); r.slots.delete(e.sl); broadcast(r, { t: 'del', id: e.id }); }
// bot fill: each team always has `size/2` members; humans push bots out, leaving humans are replaced by bots
function fill(r) {
  if (r.nb) return;                                                                   // no-bots room: real players only
  if (isBr(r)) {                                                                       // BR: humans + bots = size, but only while the drop window is open
    if (!brOpen(r)) return;
    const bots = [...r.ents.values()].filter(e => e.bot); let need = r.cfg.size - humans(r).length - bots.length;
    while (need > 0) { addBot(r, ''); need--; }
    while (need < 0 && bots.length) { removeEnt(r, bots.pop()); need++; }
    return;
  }
  if (solo(r)) {                                                                       // free for all / Gun Run: humans + bots = size, all the time
    const bots = [...r.ents.values()].filter(e => e.bot); let need = r.cfg.size - humans(r).length - bots.length;
    while (need > 0) { addBot(r, ''); need--; }
    while (need < 0 && bots.length) { const b = bots.find(x => !x.alive) || bots[bots.length - 1]; bots.splice(bots.indexOf(b), 1); removeEnt(r, b); need++; }
    return;
  }
  for (const t of ['A', 'B']) {
    const m = teamOf(r, t), hum = m.filter(e => !e.bot).length, bots = m.filter(e => e.bot);
    let need = per(r) - hum - bots.length;
    while (need > 0) { addBot(r, t); need--; }
    while (need < 0 && bots.length) { const b = bots.find(x => !x.alive) || bots[bots.length - 1]; bots.splice(bots.indexOf(b), 1); removeEnt(r, b); need++; }
  }
}
function pickRoom(mode, roomId, noNew) {
  if (roomId) { const r = rooms.get(roomId); if (r && !r.nb && r.mode === mode && humans(r).length < r.cfg.size) return r; }
  let best = null;
  for (const r of rooms.values()) {
    if (r.mode !== mode || r.priv || r.nb || humans(r).length >= r.cfg.size) continue;
    if (r.state !== 'play' || r.clock < JOIN_CUTOFF) continue;                       // not into an end screen: the client would sit in a dead round
    if (isBr(r) && !brOpen(r)) continue;                                               // BR: no joining once the drop is over
    if (!best || humans(r).length > humans(best).length) best = r;                   // fill the busiest room first so people meet
  }
  return best || (noNew ? null : makeRoom(mode));
}
function load() { let L = 0; for (const r of rooms.values()) for (const e of r.ents.values()) L += e.bot ? COST_BOT : isBr(r) ? COST_BR : COST_HUM; return L; }
const fits = add => !LOAD_MAX || load() + add <= LOAD_MAX;
function pickOther(mode, roomId) {                                                      // TDM / Hill: a human takes a bot's place, a new room brings its bots
  if (!LOAD_MAX) return { r: pickRoom(mode, roomId) };
  if (!fits(COST_HUM - COST_BOT)) return null;
  const r = pickRoom(mode, roomId, true); if (r) return { r };
  return fits(COST_HUM + (MODES[mode].size - 1) * COST_BOT) ? { r: makeRoom(mode) } : null;
}
// battle royale matchmaking: an open drop, else a new BR (up to MAX_BR and the load budget), else a bot's place in a running BR,
// else Team Deathmatch (or Hill), else full
function pickBr(roomId) {
  if (roomId) { const r = rooms.get(roomId); if (r && !r.nb && isBr(r) && brOpen(r) && humans(r).length < r.cfg.size) return { r }; }
  let open = null, n = 0, take = null, tb = null, tbS = -1;
  for (const r of rooms.values()) {
    if (!isBr(r) || r.priv || r.nb) continue; n++;
    if (brOpen(r)) { if (humans(r).length < r.cfg.size && (!open || humans(r).length > humans(open).length)) open = r; continue; }
    if (r.state !== 'play' || r.zone.ph > TAKE_PH || r.clock < JOIN_CUTOFF || aliveN(r) < TAKE_MIN_ALIVE) continue;
    const b = takeBot(r); if (b && b.s > tbS) { take = r; tb = b.e; tbS = b.s; }
  }
  const swap = COST_BR - COST_BOT;
  if (open && fits(swap)) return { r: open };
  if (n < MAX_BR && fits(COST_BR + (MODES.br.size - 1) * COST_BOT)) return { r: makeRoom('br'), fresh: 1 };
  if (take && fits(swap) && process.env.TAKEOVER !== '0') return { r: take, bot: tb };   // TAKEOVER=0: no bot takeovers (tests)
  const o = pickOther('tdm'); return o && { r: o.r, note: 'BATTLE ROYALES FULL · JOINED TEAM DEATHMATCH' };
}
function takeBot(r) {                                                                   // the live bot farthest from every human and not in a fight right now
  const t = now(), hs = humans(r).filter(h => h.alive); let best = null, bs = -1;
  for (const e of r.ents.values()) {
    if (!e.bot || !e.alive || e.p[1] < -20 || (e.hurtT && t - e.hurtT < 4) || e.hp < 40) continue;
    let d = 1e9; for (const h of hs) d = Math.min(d, (h.p[0] - e.p[0]) ** 2 + (h.p[2] - e.p[2]) ** 2);
    if (d < 40 * 40) continue;
    if (d > bs) { bs = d; best = e; }
  }
  return best ? { e: best, s: bs } : null;
}
const playerCount = () => { let n = 0; for (const r of rooms.values()) for (const e of r.ents.values()) if (!e.bot) n++; return n; };
function joinable(r) { return humans(r).length < r.cfg.size && (r.state === 'wait' || (!(r.state === 'play' && r.clock < JOIN_CUTOFF) && (!isBr(r) || brOpen(r)))); }
// no-bots matchmaking (CrazyGames build): the busiest joinable no-bots room of ANY mode (ties: the mode asked for), so the few
// players online meet; a room by id (invite) when it can still be joined; else a new room of the wanted mode that waits for NB_MIN players
// party (priv): a new private no-bots room only reachable by its code / invite link. A code that can't be joined (gone, full,
// round nearly over) falls back to normal matchmaking with a note, so the player is never stuck.
function pickNb(want, roomId, quick, priv) {
  if (roomId) { const r = rooms.get(roomId.toLowerCase()); if (r && r.nb && joinable(r)) return { r }; }
  if (!fits(want === 'br' ? COST_BR : COST_HUM)) return null;
  if (priv) return { r: makeRoom(want, true, true) };
  const miss = roomId ? 'PARTY NOT AVAILABLE · JOINED A PUBLIC MATCH' : '';
  let best = null, bs = -1;
  for (const r of rooms.values()) {
    if (!r.nb || r.priv || !joinable(r) || (!quick && r.mode !== want)) continue;
    const sc = humans(r).length * 2 + (r.mode === want ? 1 : 0);
    if (sc > bs) { bs = sc; best = r; }
  }
  return { r: best || makeRoom(want, false, true), miss };
}
function roomJn(r) { const j = joinable(r); if (j !== r.lastJ) { r.lastJ = j; broadcast(r, { t: 'jn', j }); } }   // joinable changed: clients update the CrazyGames room data
function waitInfo(r) { return { t: 'wait', n: humans(r).length, need: NB_MIN, online: playerCount() }; }
function toWait(r) {                                                                   // no-bots room down to one player: back to the warm-up until someone joins
  if (r.state === 'wait') return;
  r.state = 'wait'; r.clock = r.cfg.time; r.lastWN = -1;
  log(`room ${r.id} waiting for players (${humans(r).length})`);
}
function setHost(r) {                                                                   // desktops first (they run the bot AI better), then the longest-connected
  const h = humans(r).sort((a, b) => (b.desk - a.desk) || (a.joinT - b.joinT))[0]; r.host = h ? h.id : 0;
  if (h) send(h.ws, { t: 'host', on: true });
}
function handHost(r, to) {                                                              // a desktop joined a room hosted by a phone: the desktop takes the bots
  const old = r.ents.get(r.host); if (old && !old.bot) send(old.ws, { t: 'host', on: false });
  r.host = to.id; send(to.ws, { t: 'host', on: true }); log(`host -> ${to.name} (desktop)`);
}

// ---------- joining / leaving ----------
function join(ws, m) {
  if (m.v !== VERSION) { send(ws, { t: 'err', why: 'version', need: VERSION }, true); ws.close(); return; }
  if (MAX_PLAYERS && playerCount() >= MAX_PLAYERS) { stats.full = (stats.full || 0) + 1; send(ws, { t: 'err', why: 'full' }, true); ws.close(); return; }
  const want = MODES[m.mode] ? m.mode : 'tdm', roomId = m.room ? String(m.room) : null;
  const pk = m.nb ? pickNb(want, roomId, !!m.quick, m.priv === 1) : process.env.LOADTEST && m.fresh ? { r: makeRoom(want) } : want === 'br' ? pickBr(roomId) : pickOther(want, roomId);   // loadtest: a room per group
  if (!pk) { stats.full = (stats.full || 0) + 1; send(ws, { t: 'err', why: 'full' }, true); ws.close(); return; }
  const r = pk.r, mode = r.mode, bot = pk.bot;
  if (pk.note) stats.toTdm = (stats.toTdm || 0) + 1;
  const a = teamOf(r, 'A').filter(e => !e.bot).length, b = teamOf(r, 'B').filter(e => !e.bot).length;
  const id = nextId++, team = solo(r) ? 'p' + id : a <= b ? 'A' : 'B';
  const e = { id, bot: false, ws, team, name: clean(m.name) || 'Player' + ((Math.random() * 9000 + 1000) | 0), alive: false, hp: 100, ar: 0, k: 0, d: 0, spawned: false,
    p: [0, -50, 0], yaw: 0, sp: 0, pi: 0, w: 'ar7_lance', spawnT: 0, hitLog: [], lastHit: 0, joinT: now(), lastMsg: now(), desk: m.dev === 'm' ? 0 : 1,
    canMove: m.mv === 1, wantBr: pk.note ? now() : 0 };                              // wantBr: sent to TDM because the BRs were full; waits for a BR slot (clients with mv:1 can be moved)
  if (bot) {                                                                          // late BR join: this player takes the bot's place, health and armor
    e.take = { p: bot.p.slice(), hp: bot.hp, ar: bot.ar || 0 }; removeEnt(r, bot); stats.takeover = (stats.takeover || 0) + 1;
  }
  ws.ent = e; ws.room = r; e.sl = takeSlot(r); e.seen = new Map();
  r.ents.set(e.id, e); fill(r);                                                       // a bot on the new player's team steps out
  if (!r.host) r.host = e.id;
  nbRetarget(r); sendWelcome(r, e, pk.note || pk.miss);
  if (pk.fresh) for (const w of waiting(r.cfg.size - humans(r).length)) moveToBr(r, w, null);   // a new BR opened: players waiting in TDM come over too
  const h = r.ents.get(r.host); if (e.desk && h && h !== e && !h.desk) handHost(r, e);
  log(`join ${e.name} -> room ${r.id} (${mode}${pk.note ? ', BR full' : ''}${bot ? ', took ' + bot.name : ''}) team ${team}, ${humans(r).length} players`);
}
function sendWelcome(r, e, note, moved) {
  send(e.ws, { t: 'welcome', hz: TICK, you: e.id, team: e.team, room: r.id, mode: r.mode, map: r.map, round: r.round, host: r.host === e.id, clock: r.clock, state: r.state,
    target: tgt(r), score: r.score, hill: r.hill, hillOwn: r.hillOwn, ents: [...r.ents.values()].map(pub), joinable: joinable(r), nb: r.nb ? 1 : 0, priv: r.priv ? 1 : 0, need: NB_MIN, ...brInfo(r),
    ...(note ? { note } : {}), ...(e.take ? { late: e.take } : {}), ...(moved ? { moved: 1 } : {}) });
  broadcast(r, { t: 'add', e: pub(e) }, e.id);
}
// players waiting for a BR (sent to TDM / Hill because the BRs were full), longest-waiting first
function waiting(n) {
  const w = [];
  for (const o of rooms.values()) if (!isBr(o)) for (const e of o.ents.values()) if (!e.bot && e.wantBr && e.canMove && e.ws.readyState === 1) w.push(e);
  return w.sort((a, b) => a.wantBr - b.wantBr).slice(0, n);
}
function moveToBr(r, e, take) {                                                          // out of their TDM room, into BR room r (take: the spot, health and armor to start with)
  const old = e.ws.room; removeEnt(old, e);
  if (!humans(old).length) { rooms.delete(old.id); log(`room ${old.id} closed`); } else { fill(old); if (old.host === e.id) setHost(old); }
  Object.assign(e, { team: 'p' + e.id, alive: false, spawned: false, hp: 100, ar: 0, k: 0, d: 0, take: take || null, bw: null, rr: 0, wantBr: 0, seen: new Map(), info: 0, fl: 0 });
  setPos(e, 0, -50, 0, now());
  e.ws.room = r; e.sl = takeSlot(r); r.ents.set(e.id, e); if (!r.host) r.host = e.id;
  if (isBr(r)) fill(r);
  stats.moved = (stats.moved || 0) + 1; sendWelcome(r, e, take ? 'A BATTLE ROYALE SLOT OPENED · YOU ARE IN' : 'BATTLE ROYALE READY · DROPPING IN', true);
  log(`move ${e.name} -> BR room ${r.id}${take ? ' (quitter\'s slot)' : ''}`);
}
function brInfo(r) {
  if (!isBr(r)) return {};
  const z = r.zone, t = now();
  return { br: { seed: r.seed, taken: [...r.taken], ph: z.ph, from: z.from, to: z.to, k: z.t1 > z.t0 ? Math.min(1, (t - z.t0) / (z.t1 - z.t0)) : 1, sh: Math.max(0, z.t1 - t), next: Math.max(0, z.next - t), dps: z.dps, drop: Math.max(0, BR_DROP - (t - r.t0)), drops: r.drops, el: +(t - r.t0).toFixed(2), alive: aliveN(r) } };   // el: the round's age (the drop ship's clock)
}
function leave(ws) {
  const e = ws.ent, r = ws.room; if (!e || !r) return; ws.ent = null;
  removeEnt(r, e);
  if (!humans(r).length) { rooms.delete(r.id); log(`room ${r.id} closed`); return; }
  if (isBr(r) && !r.nb && r.state === 'play' && !brOpen(r) && e.alive) {                       // BR quitter: a waiting player takes their place (same spot, health, armor), else a bot
    const like = { p: e.p.slice(), hp: e.hp, ar: e.ar || 0, k: e.k }, w = r.zone.ph <= TAKE_PH && r.clock >= JOIN_CUTOFF && aliveN(r) >= TAKE_MIN_ALIVE - 1 ? waiting(1)[0] : null;
    if (w) moveToBr(r, w, { p: like.p, hp: like.hp, ar: like.ar });
    else { const b = addBot(r, '', like); setPos(b, e.p[0], e.p[1], e.p[2], now()); stats.subs = (stats.subs || 0) + 1; }
  }
  fill(r);
  if (r.host === e.id) setHost(r);
  if (isBr(r)) brCheckEnd(r);
  log(`leave ${e.name} <- room ${r.id}, ${humans(r).length} left`);
}

// ---------- line of sight ----------
// (code in server/los.mjs)

// ---------- hits ----------
function dist(a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); }
function hit(r, from, m) {
  if (r.state !== 'play') return;
  const s = r.ents.get(m.s), v = r.ents.get(m.v); let d = Number(m.d);
  if (!s || !v || !s.alive || !v.alive || s.team === v.team || !(d > 0)) return;
  if (s.bot ? from.id !== r.host : s.id !== from.id) return;                         // you may only shoot as yourself; only the host shoots for bots
  const t = now(), vt = Number(m.vt);                                               // vt: the moment of the victim the shooter's screen showed (server time)
  const vp = vt > t - REWIND_MAX && vt < t ? posAt(v, vt, _vp) : null;
  if (t - v.spawnT < SPAWN_PROTECT) return;
  if (s.bot) {
    if (t - s.lastHit < BOT_MIN_GAP || process.env.BOT_HITS === '0') return; d = Math.min(d, BOT_MAX_HIT);   // BOT_HITS=0: bots do no damage (tests)
  } else {
    const w = WPN[m.w] || WPN[s.w] || WPN.ar7_lance, [rpm, dmg, head, range] = w;
    if (d > dmg * head * DMG_SLACK) return reject(s, 'dmg');
    if (Math.min(dist(s.p, v.p), vp ? dist(s.p, vp) : 1e9) > range * RANGE_SLACK + 4) return reject(s, 'range');
    s.hitLog = s.hitLog.filter(x => t - x < 1); s.hitLog.push(t);                  // fire rate: hits in the last second vs the gun's rpm
    if (s.hitLog.length > rpm / 60 * 1.5 + 2) return reject(s, 'rate');
    if (r.mode === 'gun' && m.w && !gunOk(s, m.w)) return reject(s, 'gun');          // Gun Run: only your ladder gun (or the one before, while the kill message travels), sidearms, blasts
  }
  if (m.w === 'blast' && isBr(r) && Math.min(dist(s.p, v.p), vp ? dist(s.p, vp) : 1e9) > BR_BLAST_RANGE) return reject(s, 'range');   // BR: no map-wide airstrikes
  if (m.w !== 'blast' && !losMap(r.map, s.p, v.p) && !(vp && losMap(r.map, s.p, vp))) return reject(s, 'wall');   // splash damage goes round corners; the victim may be where the shooter saw them
  s.lastHit = t; stats.hits++;
  if (isBr(r)) { d *= BR_DMG; if (v.ar > 0) { const soak = Math.min(v.ar, d * BR_AR_SOAK); v.ar -= soak; d -= soak; } }   // BR: TDM damage; the shield takes half of each hit until it is gone
  v.hp = Math.max(0, v.hp - d); v.hurtT = t;
  const head = !!m.hd;
  sendDmg(r, { t: 'dmg', s: s.id, v: v.id, d: Math.round(d), hp: Math.round(v.hp), hd: head, ar: Math.round(v.ar || 0) }, v, s);
  if (v.hp <= 0) kill(r, s, v, head);
}
const gunOk = (s, w) => w === 'blast' || w === 'vex_p9' || w === 'harrow_45' || w === GUN_LADDER[Math.min(s.k, GUN_LADDER.length - 1)] || w === GUN_LADDER[Math.max(0, s.k - 1)];
// damage, binary: u8 7, u8 shooter slot (255: the zone), u8 victim slot, u8 damage, u8 hp, u8 armor, u8 flags (1 headshot, 2 zone)
const DMG = Buffer.alloc(7);
function sendDmg(r, m, v, s) {                                                          // BR: only the two players involved, the host (bots) and anyone nearby
  DMG[0] = 7; DMG[1] = s ? s.sl : 255; DMG[2] = v.sl; DMG[3] = Math.min(255, m.d); DMG[4] = Math.max(0, Math.min(255, m.hp)); DMG[5] = Math.min(255, m.ar || 0); DMG[6] = (m.hd ? 1 : 0) | (m.z ? 2 : 0);
  const br = isBr(r), b = Buffer.from(DMG);
  for (const o of r.ents.values()) if (!o.bot && o.ws.readyState === 1 && (!br || o === v || o === s || o.id === r.host || watching(r, o, now()) || (o.p[0] - v.p[0]) ** 2 + (o.p[2] - v.p[2]) ** 2 < SHOT_HEAR * SHOT_HEAR)) { queue(o.ws, b); outBy.dmg = (outBy.dmg || 0) + 7; }
}
function reject(s, why) { stats['rej_' + why] = (stats['rej_' + why] || 0) + 1; s.bad = (s.bad || 0) + 1; if (s.bad % 20 === 1) log(`reject ${why} from ${s.name} (${s.bad})`); }
function kill(r, s, v, head) {                                                     // s = null: the zone
  v.alive = false; v.deadT = now(); v.d++; if (s) s.k++;
  if (r.mode === 'tdm' && s) r.score[s.team]++;
  const place = isBr(r) ? aliveN(r) + 1 : 0;
  if (isBr(r) && r.state === 'play' && v.p[1] > -40 && r.dropN < 900) {             // BR death box: the victim's best gun (+ a heal) where they fell
    const d = [DROP_I0 + r.dropN++, +v.p[0].toFixed(2), +v.p[1].toFixed(2), +v.p[2].toFixed(2), WPN[v.bw] ? v.bw : 'ar7_lance', v.bw ? v.rr | 0 : 0];
    r.drops.push(d); broadcast(r, { t: 'drop', d });
  }
  broadcast(r, { t: 'kill', s: s ? s.id : 0, v: v.id, hd: head, score: r.score, sk: s ? s.k : 0, vd: v.d, pl: place, alive: isBr(r) ? aliveN(r) : 0 });
  if (r.mode === 'tdm' && s && r.score[s.team] >= tgt(r)) endRound(r);
  if (r.cfg.solo && s && s.k >= tgt(r)) endRound(r);                           // free for all: first to the target; Gun Run: a kill with the last gun
  if (isBr(r)) brCheckEnd(r);
}
function brCheckEnd(r) {                                                               // last one standing, or no human left in it (then the room is free for the next drop sooner)
  if (r.state !== 'play' || brOpen(r)) return;
  if (aliveN(r) <= 1 || !humans(r).some(e => e.alive || !e.spawned)) endRound(r);
}

// ---------- rounds ----------
function endRound(r) {
  if (r.state !== 'play') return;
  r.state = 'end'; r.endT = now();
  const alive = isBr(r) ? [...r.ents.values()].filter(e => e.alive) : null;
  // BR: a winner only when one is left (the clock running out with 14 alive used to crown the first player in the list)
  const win = isBr(r) ? (alive.length === 1 ? alive[0].id : 0) : r.cfg.solo ? soloWinner(r) : r.score.A > r.score.B ? 'A' : r.score.B > r.score.A ? 'B' : 'draw';
  broadcast(r, { t: 'end', win, alive: isBr(r) ? alive.length : 0, score: r.score, next: END_PAUSE, board: [...r.ents.values()].map(e => ({ id: e.id, name: e.name, team: e.team, k: e.k, d: e.d, bot: e.bot })) });
  log(`room ${r.id} round ${r.round} over: A ${r.score.A} - B ${r.score.B}`);
}
// no-bots rooms (CrazyGames build) can start with only 2 players: the kill target scales with the real players in the round
// (TDM 5 kills a player, 10 at 2 players up to 40 at 8; FFA 10 at 2-3 players up to 20). Bot-filled rooms are always full: fixed target.
function nbTarget(r) {
  if (!r.nb) return r.cfg.target;
  const n = humans(r).length;
  if (r.mode === 'tdm') return Math.min(r.cfg.target, Math.max(10, 5 * n));
  if (r.mode === 'ffa') return Math.min(r.cfg.target, 5 * Math.ceil((n + 2) / 2));
  return r.cfg.target;                                                                 // Hill (points over time), Gun Run (gun ladder), BR: not player-count based
}
const tgt = r => r.target || r.cfg.target;
function nbRetarget(r) {                                                               // a player joined mid-round: raise the target (never lower it under the lead)
  if (!r.nb || r.state !== 'play') return;
  const t = nbTarget(r); if (t <= tgt(r)) return;
  r.target = t; broadcast(r, { t: 'target', target: t });
}
function soloWinner(r) {                                                               // free for all / Gun Run: most kills (ties: fewer deaths); 0 when nobody scored or the top is tied
  const l = [...r.ents.values()].sort((a, b) => b.k - a.k || a.d - b.d);
  return !l.length || !l[0].k || (l[1] && l[1].k === l[0].k && l[1].d === l[0].d) ? 0 : l[0].id;
}
function newRound(r) {
  if (r.nb && humans(r).length < NB_MIN) { toWait(r); return; }
  let m = (Math.random() * MAPS) | 0; if (MAPS > 1 && m === r.map) m = (m + 1) % MAPS; if (isBr(r)) m = BR_MAP;
  Object.assign(r, { state: 'play', map: m, t0: now(), clock: r.cfg.time, score: { A: 0, B: 0 }, hill: null, hillOwn: '', hillAcc: 0, round: r.round + 1, fillDone: false });
  if (isBr(r)) { brReset(r); for (const e of [...r.ents.values()]) if (e.bot) { r.ents.delete(e.id); r.slots.delete(e.sl); } fill(r); }
  for (const e of r.ents.values()) if (e.seen) { e.seen.clear(); e.info = 0; }        // clients rebuild their roster on 'round': start the deltas over
  for (const e of r.ents.values()) { e.k = 0; e.d = 0; e.hp = 100; e.ar = 0; e.bw = null; e.rr = 0; e.alive = e.bot; e.spawned = false; e.spawnT = now(); setPos(e, 0, -50, 0, now()); }
  r.target = 0; r.target = nbTarget(r);
  broadcast(r, { t: 'round', map: m, round: r.round, clock: r.clock, target: tgt(r), ents: [...r.ents.values()].map(pub), ...brInfo(r) });
  if (isBr(r) && !r.priv) for (const w of waiting(r.cfg.size - humans(r).length)) moveToBr(r, w, null);   // a new drop: players waiting in TDM come over
}
function hillTick(r, dt) {
  if (r.mode !== 'hill' || !r.hill || r.state !== 'play') return;
  let a = 0, b = 0; const [hx, hy, hz] = r.hill;
  for (const e of r.ents.values()) {
    if (!e.alive) continue;
    if ((e.p[0] - hx) ** 2 + (e.p[2] - hz) ** 2 < HILL.radius ** 2 && Math.abs(e.p[1] - hy) < 3) e.team === 'A' ? a++ : b++;
  }
  const own = a && !b ? 'A' : b && !a ? 'B' : a && b ? 'X' : '';
  if (own !== r.hillOwn) { r.hillOwn = own; broadcast(r, { t: 'hill', own }); }
  if (own === 'A' || own === 'B') {
    r.hillAcc += dt * HILL.rate;
    while (r.hillAcc >= 1) { r.hillAcc -= 1; r.score[own]++; if (r.score[own] >= tgt(r)) { endRound(r); return; } }
  }
}

// ---------- messages ----------
// ---------- binary uploads ----------
// 4 my state:  u8 4, u32 clientMs, i16 x,y,z (2 cm), u16 yaw, i8 pitch (1/80), u8 speed (0.1), u8 weapon (WPN_IDS)
// 5 a shot:    u8 5, u8 shooter slot, i16 ax,ay,az, i16 bx,by,bz (2 cm)
// 6 host bots: u8 6, u32 clientMs, u8 n, n x (u8 slot, i16 x,y,z, u16 yaw, u8 speed, u8 flags), [u8 m, m x u8 slot: bots unchanged since the last upload]
// clientMs is the sender's clock; each connection learns its offset to ours, so every position carries the moment it was
// really captured (upload jitter does not turn into stutter on other screens).
const WPN_IDS = Object.keys(WPN);
function capTime(e, ms) {                                                                // the sender's clock -> our clock (s)
  const t = now(), o = t - ms / 1000;
  if (e.coff == null || o < e.coff || o - e.coff > 5) e.coff = o; else e.coff += (o - e.coff) * 0.002;
  return Math.min(t, ms / 1000 + e.coff);
}
const HIST = 32, REWIND_MAX = 0.6;
function posAt(e, t, out) {                                                               // where e was at server time t (from its recent uploads)
  const h = e.hist; out[0] = e.p[0]; out[1] = e.p[1]; out[2] = e.p[2]; if (!h) return out;
  let best = -1, bt = -1e9, nx = -1, nt = 1e18;
  for (let k = 0; k < HIST; k++) { const ht = h[k * 4]; if (!ht) continue; if (ht <= t) { if (ht > bt) { bt = ht; best = k; } } else if (ht < nt) { nt = ht; nx = k; } }   // samples either side of t
  if (best < 0) return out;
  const b = best * 4, u = nx >= 0 && nt > bt ? (t - bt) / (nt - bt) : 0, n = nx >= 0 ? nx * 4 : b;   // in between: blend, as the shooter's screen did
  out[0] = h[b + 1] + (h[n + 1] - h[b + 1]) * u; out[1] = h[b + 2] + (h[n + 2] - h[b + 2]) * u; out[2] = h[b + 3] + (h[n + 3] - h[b + 3]) * u;
  return out;
}
const _vp = [0, 0, 0];
function setPos(e, x, y, z, ct) {                                                         // a new position; remembers how long the old one held
  e.p = [x, y, z];
  const qx = q16(x * POS_STEP), qy = q16(y * POS_STEP), qz = q16(z * POS_STEP), c = e.cq || (e.cq = new Int32Array(6));
  if (qx !== c[0] || qy !== c[1] || qz !== c[2]) { c[3] = c[0]; c[4] = c[1]; c[5] = c[2]; c[0] = qx; c[1] = qy; c[2] = qz; e.holdT = e.confT || ct; e.posT = ct; }
  const h = e.hist || (e.hist = new Float64Array(HIST * 4)), i = (e.hi = ((e.hi | 0) + 1) % HIST) * 4;   // recent positions (for hit checks against what the shooter saw)
  h[i] = ct; h[i + 1] = x; h[i + 2] = y; h[i + 3] = z;
  e.confT = ct;
}
const unwrapMs = ms => { const t = now(), base = Math.round(t * 1000) >>> 0, d = ((ms - base) | 0) / 1000; return t + d; };   // u32 server ms -> server time
const bySlot = (r, sl) => { for (const e of r.ents.values()) if (e.sl === sl) return e; return null; };
function onBin(ws, b) {
  const e = ws.ent, r = ws.room; if (!e || !r || b.length < 2) return;
  e.lastMsg = now();
  if (b[0] === 4 && b.length >= 15) {
    const ct = capTime(e, b.readUInt32LE(1));
    setPos(e, b.readInt16LE(5) / 50, b.readInt16LE(7) / 50, b.readInt16LE(9) / 50, ct);
    e.yaw = b.readUInt16LE(11) / 65536 * 2 * Math.PI - Math.PI; e.pi = b.readInt8(13) / 80; e.sp = b[14] / 10; if (b.length > 15 && WPN_IDS[b[15]]) e.w = WPN_IDS[b[15]];
  } else if (b[0] === 5 && b.length >= 14) {
    const sh = b[1] === e.sl ? e : e.id === r.host ? bySlot(r, b[1]) : null; if (!sh || (sh !== e && !sh.bot)) return;
    onShot(sh, [b.readInt16LE(2) / 50, b.readInt16LE(4) / 50, b.readInt16LE(6) / 50], [b.readInt16LE(8) / 50, b.readInt16LE(10) / 50, b.readInt16LE(12) / 50]);
  } else if (b[0] === 8 && b.length >= 7) {                                              // 8 a hit: u8 8, u8 shooter slot, u8 victim slot, u16 damage*10, u8 flags (1 head), u8 weapon, [u32 victim time, server ms]
    const sh = bySlot(r, b[1]), v = bySlot(r, b[2]); if (!sh || !v) return;
    const vt = b.length >= 11 ? unwrapMs(b.readUInt32LE(7)) : 0;
    hit(r, e, { s: sh.id, v: v.id, d: b.readUInt16LE(3) / 10, hd: b[5] & 1, w: WPN_IDS[b[6]], vt });
  } else if (b[0] === 6 && b.length >= 6 && e.id === r.host) {
    const ct = capTime(e, b.readUInt32LE(1)), n = Math.min(b[5], ((b.length - 6) / 11) | 0);
    for (let i = 0, o = 6; i < n; i++, o += 11) {
      const bot = bySlot(r, b[o]); if (!bot || !bot.bot) continue;
      setPos(bot, b.readInt16LE(o + 1) / 50, b.readInt16LE(o + 3) / 50, b.readInt16LE(o + 5) / 50, ct);
      bot.yaw = b.readUInt16LE(o + 7) / 65536 * 2 * Math.PI - Math.PI; bot.sp = b[o + 9] / 10; bot.fl = b[o + 10];
    }
    const so = 6 + n * 11, m = b.length > so ? Math.min(b[so], b.length - so - 1) : 0;   // unchanged bots: still where they were at this moment
    for (let i = 0; i < m; i++) { const bot = bySlot(r, b[so + 1 + i]); if (bot && bot.bot && bot.cq) bot.confT = ct; }
  }
}
function onMsg(ws, raw, bin) {
  if (bin) { onBin(ws, raw); return; }
  let m; try { m = JSON.parse(raw); } catch { return; }
  if (!m || typeof m.t !== 'string') return;
  if (m.t === 'join') { if (!ws.ent) join(ws, m); return; }
  const e = ws.ent, r = ws.room; if (!e || !r) return;
  e.lastMsg = now();
  switch (m.t) {
    case 's':                                                                          // my state: [x,y,z], yaw, pitch, speed, weapon
      if (Array.isArray(m.p) && m.p.length === 3 && m.p.every(Number.isFinite)) setPos(e, m.p[0], m.p[1], m.p[2], now());
      e.yaw = +m.y || 0; e.pi = +m.pi || 0; e.sp = +m.sp || 0; if (WPN[m.w]) e.w = m.w;
      break;
    case 'b':                                                                          // host: bot states [[id,x,y,z,yaw,speed,flags],...]
      if (e.id !== r.host || !Array.isArray(m.l)) break;
      for (const q of m.l) { const b = r.ents.get(q[0]); if (b && b.bot && [q[1], q[2], q[3]].every(Number.isFinite)) { setPos(b, q[1], q[2], q[3], now()); b.yaw = +q[4] || 0; b.sp = +q[5] || 0; b.fl = q[6] | 0; } }
      break;
    case 'f': {                                                                        // a shot to draw: rides in the shooter's snapshot record
      const sh = m.s === e.id ? e : e.id === r.host ? r.ents.get(m.s) : null; if (!sh || (sh !== e && !sh.bot)) break;
      if (Array.isArray(m.a) && Array.isArray(m.b)) onShot(sh, m.a, m.b);
      break;
    }
    case 'h': hit(r, e, m); break;
    case 'r':                                                                          // I respawned at p
      if (r.state !== 'play' || e.alive) break;
      if (isBr(r) && e.spawned) break;                                                   // BR: one life
      e.spawned = true; e.alive = true; e.hp = 100; e.spawnT = now();
      if (e.take) { e.hp = e.take.hp; e.ar = e.take.ar; setPos(e, e.take.p[0], e.take.p[1], e.take.p[2], now()); e.take = null; }   // late join: where the bot was
      else if (Array.isArray(m.p) && m.p.length === 3 && m.p.every(Number.isFinite)) setPos(e, m.p[0], m.p[1], m.p[2], now());
      broadcast(r, { t: 'sp', id: e.id, p: e.p }, e.id);
      break;
    case 'br': {                                                                        // host: a bot respawned at p
      const b = r.ents.get(m.id); if (e.id !== r.host || !b || !b.bot || b.alive || r.state !== 'play' || isBr(r)) break;
      b.alive = true; b.hp = 100; b.spawnT = now(); if (Array.isArray(m.p) && m.p.length === 3 && m.p.every(Number.isFinite)) setPos(b, m.p[0], m.p[1], m.p[2], now());
      broadcast(r, { t: 'sp', id: b.id, p: b.p }, e.id);
      break;
    }
    case 'hillpos':                                                                    // host: where the hill is on this map (same for every client)
      if (e.id === r.host && Array.isArray(m.p) && !r.hill) { r.hill = m.p.map(Number); broadcast(r, { t: 'hillpos', p: r.hill }); }
      break;
    case 'pick': {                                                                     // BR loot: first come first served (index into the seeded loot list)
      const i = m.i | 0; if (!isBr(r) || r.state !== 'play' || r.taken.has(i) || i < 0 || i > 2000 || (i >= DROP_I0 && !r.drops.some(d => d[0] === i))) break;
      const by = m.s && m.s !== e.id ? r.ents.get(m.s) : e; if (!by || !by.alive || (by !== e && !(by.bot && e.id === r.host))) break;
      r.taken.add(i);
      if (m.k === 'med') by.hp = Math.min(100, by.hp + 50); else if (m.k === 'armor') by.ar = Math.min(BR_AR_MAX, by.ar + 50);
      else if (m.k === 'chest') by.ar = Math.min(BR_AR_MAX, by.ar + 25);                      // chest: a good gun (client) + 25 shield
      else if (m.k === 'box') by.hp = Math.min(100, by.hp + 30);                        // death box: their gun (client) + 30 health
      if ((m.k === 'gun' || m.k === 'chest' || m.k === 'box') && WPN[m.w] && (!by.bw || (m.rr | 0) >= (by.rr | 0))) { by.bw = m.w; by.rr = Math.max(0, Math.min(4, m.rr | 0)); }   // best gun so far: what their death box holds
      broadcast(r, { t: 'took', i, by: by.id, hp: Math.round(by.hp), ar: Math.round(by.ar) });
      break;
    }
    case 'emote': broadcast(r, { t: 'emote', s: e.id, k: String(m.k).slice(0, 12) }, e.id); break;
    case 'ping': send(ws, { t: 'pong', c: m.c }, true); break;                         // not queued: it measures the round trip
  }
}

// ---------- loop ----------
let lastT = now();
setInterval(() => {
  const t = now(), dt = t - lastT; lastT = t;
  try { tick(t, dt); } finally { stats.tickMs += (now() - t) * 1000; stats.ticks++; }
}, 1000 / TICK);
function tick(t, dt) {
  tickRooms(t, dt);
  for (const ws of pending) flush(ws, null); pending.clear();                          // rooms between rounds, sockets that got no snapshot
}
function tickRooms(t, dt) {
  for (const r of rooms.values()) {
    for (const e of humans(r)) if (t - e.lastMsg > 30) { log(`timeout ${e.name}`); e.ws.terminate(); }
    if (r.nb) {                                                                        // no-bots room: start at NB_MIN players, back to waiting below it
      const n = humans(r).length;
      if (r.state === 'wait') { if (n >= NB_MIN) newRound(r); else if (n !== r.lastWN) { r.lastWN = n; broadcast(r, waitInfo(r)); } }
      else if (r.state === 'play' && n < NB_MIN && (!isBr(r) || brOpen(r))) { toWait(r); broadcast(r, waitInfo(r)); r.lastWN = n; }
      if (r.state === 'wait') { roomJn(r); continue; }
    }
    roomJn(r);
    if (r.state === 'play') {
      r.clock = Math.max(0, r.cfg.time - (t - r.t0));
      hillTick(r, dt);
      if (isBr(r)) { if (!r.fillDone && !brOpen(r)) { r.fillDone = true; brCheckEnd(r); } brZone(r, t, dt); if (r.state !== 'play') continue; }
      if (r.clock <= 0) endRound(r);
    } else if (t - r.endT >= END_PAUSE) newRound(r);
    if (r.state !== 'play') continue;
    snapRoom(r, t);
  }
}

// ---------- binary snapshots: per receiver, interest managed, delta coded ----------
// Each human gets their own snapshot every tick (20 Hz). An entity is in it only when something about it changed since
// the last time THIS receiver got it, and only as often as its distance allows: under NEAR_A m every tick, under NEAR_B m every
// 2nd tick, further away every FAR_IV-th tick. Values are sent as changes against what this receiver already has (the socket is
// ordered and reliable, so deltas are safe); positions use 1 byte per axis while the move fits.
// The host gets every human every tick (it aims the bots at them). Shots ride along in the shooter's record.
// Layout (little endian):
//   u8 5, u8 flags (1: info block, 2: slot bitmap), u32 server ms, [info: u16 clock*10, u16 scoreA, u16 scoreB, u8 alive, u16 zoneNext*10, u16 zoneShrink*10],
//   then either (no flag 2) u8 n and n records "u8 slot, u8 mask, ..." or (flag 2) u8 nb, nb bytes of slot bitmap (bit i = slot i)
//   and one record "u8 mask, ..." per set bit, in slot order (whichever is shorter). After the mask, by mask bit:
//     1 pos delta i8 x3 (2 cm)   2 pos i16 x3 (2 cm)   1|2 both: pos delta i8 x, i8 z (height unchanged)
//     [any of 1|2 and not 16: u8 position age, 2 ms steps]   4 yaw: i8 change (2pi/4096), or -128 + u16 absolute
//     8 pitch i8 (1/80 rad)   16 (with 1|2) the position age byte is left out: same as the last one in this snapshot   32 flags u8 (alive | fl<<1)
//     64 shot: u8 count, yaw (i8 change from the record's yaw in 2pi/4096, or -128 + u16 2pi/65536), i8 pitch (1/120 rad), u8 range m   128 hold: u8, the previous position held until this long ago (4 ms steps)
// Small turns are left out: under 0.5 deg (yaw) / 1.4 deg (pitch) close up, 2 deg past NEAR_A (YAW_DB, PITCH_DB); that can't be seen and the error never grows past it.
const SHOT_HEAR = 160, NEAR_A = 50, NEAR_B = 120, FAR_IV = 4, INFO_EVERY = TICK, POS_STEP = 50, YAW_DB = 23, PITCH_DB = 3, YAW_DB_NEAR = 6, PITCH_DB_NEAR = 2;
let tickN = 0, out = Buffer.alloc(8192), out2 = Buffer.alloc(8192), recAt = new Int32Array(256);
const bySl = (a, b) => a.sl - b.sl;
const stats = { snapBytes: 0, snaps: 0, tickMs: 0, ticks: 0, hits: 0, inBytes: 0, packets: 0 };
const q16 = v => Math.max(-32768, Math.min(32767, Math.round(v)));
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const yawQ = a => Math.round((wrap(a) + Math.PI) / (2 * Math.PI) * 4096) & 4095;       // 12-bit yaw (0.09 deg)
function quant(e) {                                                                      // once per tick: the entity's state as integers
  const q = e.q || (e.q = new Int32Array(8));
  if (!e.cq) setPos(e, e.p[0], e.p[1], e.p[2], now());
  q[0] = e.cq[0]; q[1] = e.cq[1]; q[2] = e.cq[2]; q[3] = yawQ(e.yaw);
  if (e.mvK === undefined || (e.p[0] - e.mvX) ** 2 + (e.p[2] - e.mvZ) ** 2 > 4) { e.mvK = (e.mvK | 0) + 1; e.mvX = e.p[0]; e.mvZ = e.p[2]; }   // for the line-of-sight cache
  q[4] = Math.max(-127, Math.min(127, Math.round(e.pi * 80))); q[5] = 0; q[6] = (e.alive ? 1 : 0) | ((e.fl & 127) << 1); q[7] = e.shotN | 0;   // q[5] (speed) is unused: clients work it out from the positions
}
function onShot(e, a, b) {                                                               // a shot to draw: counted into the shooter's next records
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], h = Math.hypot(dx, dz);
  if (![dx, dy, dz].every(Number.isFinite)) return;
  e.shotN = (e.shotN | 0) + 1; e.shotYaw = Math.round((Math.atan2(dx, dz) + Math.PI) / (2 * Math.PI) * 65536) & 65535;
  e.shotPi = Math.max(-127, Math.min(127, Math.round(Math.atan2(dy, h) * 120))); e.shotD = Math.min(255, Math.round(Math.hypot(h, dy)));
}
// Mid-range pairs behind walls go at the far rate. Line of sight per pair of slots, re-checked about every LOS_EVERY ticks (1 s)
// if either of them moved 2 m since, else every 4 s (spread out, at most LOS_BUDGET checks a tick per room; a pair not checked
// yet counts as visible). One direction only (eye of a to body of b): it only picks a send rate, hits have their own check.
const LOS_EVERY = 15, LOS_BUDGET = 60;
// Dead: everyone at full rate while the kill cam runs; in BR the player is then on the end screen until the round ends
// (minutes), so after BR_OUT_AFTER s they get no records at all (scores, kills and the alive count still come).
const BR_OUT_AFTER = 4;
const watching = (r, o, t) => !o.alive && !(isBr(r) && o.spawned && t - (o.deadT || 0) > BR_OUT_AFTER);   // BR: still on the drop ship (not spawned yet) = sees everyone, like a fresh spectator
function seesMid(r, a, b) {
  const i = a.sl < b.sl ? a.sl * 256 + b.sl : b.sl * 256 + a.sl;
  if (!r.vis) { r.vis = new Uint8Array(65536); r.visT = new Int32Array(65536).fill(-1e6); r.visM = new Int32Array(65536); r.visN = 0; }
  const age = tickN - r.visT[i], mv = a.mvK + b.mvK;                                  // mvK: counts 2 m moves, so the sum changes when either one moved
  if (age >= LOS_EVERY && (mv !== r.visM[i] || age >= LOS_EVERY * 4) && r.visN < LOS_BUDGET) { r.visN++; r.visT[i] = tickN; r.visM[i] = mv; r.vis[i] = losMap(r.map, a.p, b.p) ? 0 : 1; }
  return r.vis[i] === 0;
}
function snapRoom(r, t) {
  r.visN = 0;
  const list = [...r.ents.values()].sort(bySl), n = list.length;              // slot order (the bitmap form needs it)
  for (const e of list) quant(e);
  for (const e of list) {                                                          // how close each human is to the nearest live bot (the host aims the bots at them)
    if (e.bot) continue; let m = 1e12;
    for (const b of list) if (b.bot && b.alive) { const d = (b.p[0] - e.p[0]) ** 2 + (b.p[2] - e.p[2]) ** 2; if (d < m) m = d; }
    e.botD2 = m;
  }
  tickN++;
  const br = isBr(r);
  for (const rc of list) {
    if (rc.bot || rc.ws.readyState !== 1) continue;
    if (out.length < 64 + n * 24) { out = Buffer.alloc(64 + n * 48); out2 = Buffer.alloc(64 + n * 48); }
    const host = rc.id === r.host, px = rc.p[0], pz = rc.p[2], all = watching(r, rc, t), gone = !rc.alive && !all, seen = rc.seen;
    let k = 0; out[k++] = 5; const info = (tickN - (rc.info | 0)) >= INFO_EVERY && !(tickN & 1); out[k++] = info ? 1 : 0; out.writeUInt32LE(Math.round(t * 1000) >>> 0, k); k += 4;
    if (info) {
      rc.info = tickN;
      out.writeUInt16LE(Math.round(r.clock * 10), k); out.writeUInt16LE(r.score.A, k + 2); out.writeUInt16LE(r.score.B, k + 4); k += 6;
      out[k++] = br ? Math.min(255, aliveN(r)) : 0;
      const z = r.zone; out.writeUInt16LE(br ? Math.min(65535, Math.round(Math.max(0, z.next - t) * 10)) : 0, k); out.writeUInt16LE(br ? Math.min(65535, Math.round(Math.max(0, z.t1 - t) * 10)) : 0, k + 2); k += 4;
    }
    const nAt = k++; let cnt = 0, lastAge = -1;
    for (const e of list) {
      if (e === rc || cnt >= 255 || (host && e.bot) || (gone && !(host && !e.bot))) continue;   // the host runs the bots itself; out of the BR: nothing (the host still gets the humans)
      const d2 = (e.p[0] - px) ** 2 + (e.p[2] - pz) ** 2;
      const dd = host && !e.bot ? Math.min(d2, e.botD2) : d2;                         // the host needs a human as often as the nearest bot (or the host) needs it
      let iv = all || dd < NEAR_A * NEAR_A ? 1 : dd < NEAR_B * NEAR_B ? 2 : FAR_IV;   // dead receivers spectate anywhere: everyone at full rate
      if (iv === 2 && br && dd === d2 && !seesMid(r, rc, e)) iv = FAR_IV;                           // mid range behind walls: the far rate
      if (iv > 1 && tickN % iv) continue;                                             // all on the same ticks: a player with nobody close gets no packet at all in between
      const q = e.q; let s = seen.get(e.id);
      if (!s) { s = new Float64Array(11); s[9] = -1; seen.set(e.id, s); }
      let mask = 0, dx = 0, dy = 0, dz = 0;
      if (s[9] < 0) mask = 2 | 4 | 8 | 32;                                              // first time: everything, absolute
      else {
        dx = q[0] - s[0]; dy = q[1] - s[1]; dz = q[2] - s[2];
        if (dx || dy || dz) mask |= (dx >= -127 && dx <= 127 && dy >= -127 && dy <= 127 && dz >= -127 && dz <= 127) ? (dy ? 1 : 3) : 2;
        const dyw = Math.abs(((q[3] - s[3] + 6144) % 4096) - 2048), dpi = Math.abs(q[4] - s[4]), near = all || d2 < NEAR_A * NEAR_A;
        if (dyw >= (near ? YAW_DB_NEAR : YAW_DB)) mask |= 4; if (dpi >= (near ? PITCH_DB_NEAR : PITCH_DB)) mask |= 8; if (q[6] !== s[6]) mask |= 32;
        if (q[7] !== s[7]) mask |= 64;
      }
      if (!mask) continue;                                                                   // nothing new: costs nothing
      const c = e.cq, hold = (mask & 3) && s[9] >= 0 && s[0] === c[3] && s[1] === c[4] && s[2] === c[5] && e.holdT > s[10] + 0.06;
      if (hold) mask |= 128;                                                                 // it stood still a while: say until when, so the client doesn't glide
      recAt[cnt] = k; out[k++] = e.sl; const mAt = k; out[k++] = mask;
      const pm = mask & 3;
      if (pm === 1) { out.writeInt8(dx, k); out.writeInt8(dy, k + 1); out.writeInt8(dz, k + 2); k += 3; }
      else if (pm === 3) { out.writeInt8(dx, k); out.writeInt8(dz, k + 1); k += 2; }
      else if (pm === 2) { out.writeInt16LE(q[0], k); out.writeInt16LE(q[1], k + 2); out.writeInt16LE(q[2], k + 4); k += 6; }
      if (mask & 3) {                                                                        // how old this position is (2 ms steps); 16: same as the record before
        const age = Math.min(255, Math.max(0, Math.round((t - e.posT) * 500)));
        if (age === lastAge) out[mAt] |= 16; else { out[k++] = age; lastAge = age; }
      }
      if (mask & 128) out[k++] = Math.min(255, Math.max(0, Math.round((t - e.holdT) * 250)));   // the old position held until this long ago (4 ms steps)
      if (mask & 4) {                                                                        // yaw: i8 change, or -128 then the full u16
        const dyw = ((q[3] - s[3] + 6144) % 4096) - 2048;
        if (s[9] >= 0 && dyw >= -127 && dyw <= 127) out.writeInt8(dyw, k++); else { out.writeInt8(-128, k); out.writeUInt16LE(q[3], k + 1); k += 3; }
      }
      if (mask & 8) out.writeInt8(q[4], k++);
      if (mask & 32) out[k++] = q[6];
      if (mask & 64) {                                                                       // shot: aim as a change from the facing the client now has (players shoot where they look)
        out[k++] = Math.min(255, q[7] - s[7]); const so = (((e.shotYaw >> 4) - ((mask & 4) ? q[3] : s[3]) + 6144) % 4096) - 2048;
        if (so >= -127 && so <= 127) out.writeInt8(so, k++); else { out.writeInt8(-128, k); out.writeUInt16LE(e.shotYaw | 0, k + 1); k += 3; }
        out.writeInt8(e.shotPi | 0, k); out[k + 1] = e.shotD | 0; k += 2;
      }
      for (let j = 0; j < 8; j++) if (j !== 3 && j !== 4) s[j] = q[j]; if (mask & 4) s[3] = q[3]; if (mask & 8) s[4] = q[4];   // left-out turns stay as the client has them
      s[8] = tickN; s[9] = 1; if (mask & 3) s[10] = e.posT; cnt++;
    }
    out[nAt] = cnt;
    if (!cnt && !info) { if (rc.ws.q?.length) { flush(rc.ws, null); pending.delete(rc.ws); } continue; }   // nothing changed: no snapshot at all
    let pk = out.subarray(0, k);
    const nb = cnt ? (out[recAt[cnt - 1]] >> 3) + 1 : 0;                              // bitmap bytes up to the highest slot sent
    if (nb < cnt) {                                                                    // the bitmap is shorter than one slot byte per record
      out.copy(out2, 0, 0, nAt); out2[1] |= 2; let j = nAt; out2[j++] = nb; out2.fill(0, j, j + nb);
      for (let i = 0; i < cnt; i++) { const a = recAt[i], sl = out[a]; out2[j + (sl >> 3)] |= 1 << (sl & 7); }
      let w = j + nb; recAt[cnt] = k;
      for (let i = 0; i < cnt; i++) { out.copy(out2, w, recAt[i] + 1, recAt[i + 1]); w += recAt[i + 1] - recAt[i] - 1; }
      pk = out2.subarray(0, w); k = w;
    }
    flush(rc.ws, Buffer.from(pk)); pending.delete(rc.ws);
    stats.snapBytes += k; stats.snaps++; outBy.snap = (outBy.snap || 0) + k;
  }
}

function log(s) { if (!process.env.QUIET) console.log(new Date().toISOString().slice(11, 19), s); }

// plain HTTP: health check + player count (handy for the lobby "players online" line)
const srv = http.createServer((req, res) => {
  const n = [...rooms.values()].reduce((a, r) => a + humans(r).length, 0);
  res.writeHead(200, { 'content-type': 'application/json', 'access-control-allow-origin': '*' });
  const body = { ok: true, v: VERSION, players: n, nb: [...rooms.values()].reduce((a, r) => a + (r.nb ? humans(r).length : 0), 0), rooms: rooms.size, load: Math.round(load()), loadMax: LOAD_MAX || null };
  if (req.url === '/stats') Object.assign(body, { ents: [...rooms.values()].reduce((a, r) => a + r.ents.size, 0), ...stats, sockOut: sockBytes(), outBy, mem: Math.round(process.memoryUsage().rss / 1e6) });
  res.end(JSON.stringify(body));
});
// permessage-deflate is OFF by default: on our binary deltas it saves only ~7% of bytes but was ~60% of the server's CPU (zlib, both ways).
// PMD=1 turns it on (small window, fast level).
const wss = new WebSocketServer({ server: srv, maxPayload: 16 * 1024, perMessageDeflate: process.env.PMD !== '1' ? false : { threshold: 24, serverMaxWindowBits: Number(process.env.PMD_BITS || 9), clientMaxWindowBits: Number(process.env.PMD_BITS || 9), zlibDeflateOptions: { level: Number(process.env.PMD_LEVEL || 1), memLevel: 4 } } });
let sockBytesClosed = 0;
const sockBytes = () => { let n = sockBytesClosed; for (const ws of wss.clients) n += ws._socket?.bytesWritten || 0; return n; };   // what really left (WebSocket frames, before TLS)
wss.on('connection', ws => {
  ws.on('close', () => { sockBytesClosed += ws._socket?.bytesWritten || 0; });
  if (process.env.COUNT_WRITES && ws._socket) { const so = ws._socket, w = so.write.bind(so); so.write = (...a) => { if (!so.writableCorked) stats.writes = (stats.writes || 0) + 1; return w(...a); }; const u = so.uncork.bind(so); so.uncork = () => { if (so.writableCorked === 1) stats.writes = (stats.writes || 0) + 1; return u(); }; }
  ws.on('message', (d, bin) => { stats.inBytes += d.length; onMsg(ws, d, bin); });
  ws.on('close', () => leave(ws));
  ws.on('error', () => {});
});
srv.listen(PORT, () => log(`Blastline server on :${PORT}`));
// Render free plan sleeps after 15 min with no inbound traffic (first visitor then waits ~1 min). Render sets RENDER_EXTERNAL_URL;
// a request to our own public URL goes through Render's edge and counts as traffic, so ping it every 10 min. KEEP_AWAKE=0 turns it off.
// One always-on free service uses ~744 of the 750 free hours a month.
if (process.env.RENDER_EXTERNAL_URL && process.env.KEEP_AWAKE !== '0') {
  const url = process.env.RENDER_EXTERNAL_URL.replace(/\/$/, '') + '/';
  setInterval(() => { fetch(url, { signal: AbortSignal.timeout(20000) }).catch(e => log(`keep-awake ping failed: ${e.message}`)); }, Number(process.env.KEEP_AWAKE_MIN || 10) * 60000).unref();
}
export { rooms, MODES };
process.on('SIGTERM', () => process.exit(0));                                    // hosts (Render) stop with SIGTERM: exit cleanly

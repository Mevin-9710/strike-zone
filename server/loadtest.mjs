// Load test for the Blastline server: starts server.mjs pinned to ONE cpu core (like the 1 CPU VPS), then fills it with
// simulated players (plain WebSocket clients that move, shoot and hit like the game does; one per room also streams the bots
// like a real host). Reports server CPU, memory, tick time and bandwidth for each step.
//   node server/loadtest.mjs                       default steps (BR rooms of 50 with 10 / 25 / 50 humans; TDM rooms of 8)
//   TARGET=wss://host node server/loadtest.mjs     load a DEPLOYED server instead (no local spawn; CPU column empty, see tickHz: 15 = keeping up)
//   STEPS="br:4x50:10,br:8x50:10" node server/loadtest.mjs     custom: mode:ROOMSxSIZE:HUMANS[:tight]   (tight = all within 60 m)
//   STEPS="br:2x50:25+tdm:6x8:8+hill:4x8:8"                       several modes at the same time
import { spawn, execSync } from 'node:child_process';
import fs from 'node:fs';
import WebSocket from 'ws';
const HIT_DMG = Number(process.env.HIT_DMG || 1);   // damage per fake hit (HIT_DMG=20: players die, BR rooms fill with eliminated players on the end screen)
const PORT = 8811, TARGET = process.env.TARGET, WS_URL = TARGET || `ws://127.0.0.1:${PORT}`, HTTP_URL = TARGET ? TARGET.replace(/^ws/, 'http') : `http://127.0.0.1:${PORT}`, SECS = Number(process.env.SECS || 20);
const STEPS = (process.env.STEPS || 'br:1x50:10,br:1x50:25,br:1x50:50,br:4x50:10,br:8x50:10,br:12x50:10,br:4x50:25:tight,tdm:25x8:4').split(',');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const clk = Number(execSync('getconf CLK_TCK')) || 100;
function cpuOf(pid) { const f = fs.readFileSync(`/proc/${pid}/stat`, 'utf8').split(') ')[1].split(' '); return (Number(f[11]) + Number(f[12])) / clk; }
async function stats() { return (await fetch(`${HTTP_URL}/stats`)).json(); }

// How a fake player moves (humans and bots): runs 2-8 s at 5.5 m/s with smooth turns, then stands 1-5 s looking around (looting,
// aiming), jumps now and then; the ground goes up and down so heights change while moving.
const ground = (x, z) => 0.2 + 1.2 * Math.sin(x / 17) * Math.cos(z / 13);
function walk(m, p, dt) {
  const t = performance.now() / 1000;
  if (!m.ph || t > m.until) { m.ph = m.ph === 'run' ? 'stand' : 'run'; m.until = t + (m.ph === 'run' ? 2 + Math.random() * 6 : 1 + Math.random() * 4); m.turn = (Math.random() - 0.5) * 1.5; m.yaw ??= Math.random() * 6.283; m.pi = 0; m.jt = -1; }
  if (m.ph === 'run') {
    m.turn += (Math.random() - 0.5) * 0.3; m.turn = Math.max(-1.5, Math.min(1.5, m.turn)); m.yaw += m.turn * dt;
    p[0] += Math.sin(m.yaw) * 5.5 * dt; p[2] += Math.cos(m.yaw) * 5.5 * dt;
    if (m.jt < 0 && Math.random() < 0.01) m.jt = 0;
  } else if (Math.random() < 0.05) m.turn = (Math.random() - 0.5) * 2; else if (m.ph === 'stand') m.yaw += m.turn * dt * (Math.random() < 0.5 ? 1 : 0);
  let y = ground(p[0], p[2]); if (m.jt >= 0) { m.jt += dt; y += Math.max(0, 5 * m.jt - 9.8 * m.jt * m.jt); if (m.jt > 0.55) m.jt = -1; }
  p[1] = y; m.pi += ((Math.random() - 0.5) * 0.2 - m.pi * 0.2) * (m.ph === 'stand' ? 1 : 0.2);
}

function fakeClient(mode, room, tight, fresh) {
  return new Promise(res => {
    const ws = new WebSocket(WS_URL), c = { ws, id: 0, host: false, bots: new Set(), room: '', inB: 0, p: [0, 0, 0], v: [0, 0], t0: 0 };
    const centre = 116, R = tight ? 60 : 160;
    const rnd = () => { const a = Math.random() * 6.283, r = Math.sqrt(Math.random()) * R / 2; return [centre + Math.cos(a) * r, 0.2, centre + Math.sin(a) * r]; };
    c.p = mode === 'br' ? rnd() : [Math.random() * 60, 0.2, Math.random() * 44];
    ws.on('open', () => ws.send(JSON.stringify({ t: 'join', v: 2, mode, name: 'Load' + ((Math.random() * 1e4) | 0), room, dev: 'd', fresh: !!fresh })));
    ws.on('message', (d, bin) => {
      c.inB += d.length;
      if (bin) { if (d[0] === 9) for (let k = 1; k + 3 <= d.length;) { const n = d.readUInt16LE(k), kind = d[k + 2]; if (kind === 0) onJson(JSON.parse(d.subarray(k + 3, k + 3 + n))); k += 3 + n; } return; }
      onJson(JSON.parse(d));
    });
    const onJson = m => {
      if (m.t === 'welcome') { c.id = m.you; c.host = m.host; c.room = m.room; c.sl = m.ents.find(e => e.id === m.you).sl; c.slot = new Map(); for (const e of m.ents) { c.slot.set(e.id, e.sl); if (e.bot) c.bots.add(e.id); } ws.send(JSON.stringify({ t: 'r', p: c.p })); res(c); }
      else if (m.t === 'add') { c.slot.set(m.e.id, m.e.sl); if (m.e.bot) c.bots.add(m.e.id); }
      else if (m.t === 'del') c.bots.delete(m.id);
      else if (m.t === 'host') c.host = m.on !== false;
      else if (m.t === 'kill' && m.v === c.id && mode !== 'br') setTimeout(() => ws.readyState === 1 && ws.send(JSON.stringify({ t: 'r', p: c.p })), 2000);
      else if (m.t === 'round') ws.send(JSON.stringify({ t: 'r', p: c.p }));
    };
    ws.on('error', () => {});
  });
}
const botPos = new Map();
function drive(clients, all) {                                         // 20 Hz like the game: state, bots (host), shots and hits now and then (binary, as game/net.js sends)
  const buf = Buffer.alloc(6 + 11 * 255), st = Buffer.alloc(16), sh = Buffer.alloc(14), t0 = performance.now();
  const shot = (c, sl, a, b) => { sh[0] = 5; sh[1] = sl; [a[0], a[1], a[2], b[0], b[1], b[2]].forEach((v, i) => sh.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(v * 50))), 2 + i * 2)); c.ws.send(Buffer.from(sh)); };   // copies: ws may hold a buffer until compression is done
  return setInterval(() => {
    const ms = Math.round(performance.now() - t0) >>> 0;
    for (const c of clients) {
      if (c.ws.readyState !== 1) continue;
      walk(c.m || (c.m = {}), c.p, 0.05);
      const fire = Math.random() < 0.15, tg = fire ? all[(Math.random() * all.length) | 0] : null;   // ~3 shots a second, every 3rd one hits someone
      if (tg && tg !== c) c.m.yaw = Math.atan2(tg.p[0] - c.p[0], tg.p[2] - c.p[2]) + Math.PI;   // face what you shoot (the upload's yaw is offset by pi, like the game's)
      c.yaw = c.m.yaw;
      st[0] = 4; st.writeUInt32LE(ms, 1); st.writeInt16LE(Math.round(c.p[0] * 50), 5); st.writeInt16LE(Math.round(c.p[1] * 50), 7); st.writeInt16LE(Math.round(c.p[2] * 50), 9);
      st.writeUInt16LE(Math.round((c.yaw % 6.283 + 6.283) % 6.283 / 6.283 * 65535), 11); st.writeInt8(Math.round(c.m.pi * 80), 13); st[14] = 32; st[15] = 3; c.ws.send(Buffer.from(st));
      if (fire) {
        shot(c, c.sl, c.p, tg.p);
        if (tg !== c && tg.room === c.room && Math.random() < 0.33) c.ws.send(JSON.stringify({ t: 'h', s: c.id, v: tg.id, d: HIT_DMG, hd: 0, w: 'ar7_lance' }));
      }
      if (c.host && c.bots.size) {
        let n = 0;
        for (const id of c.bots) {
          let p = botPos.get(id); if (!p) botPos.set(id, p = [c.p[0] + (Math.random() - 0.5) * 120, 0.2, c.p[2] + (Math.random() - 0.5) * 120]);
          walk(p.m || (p.m = {}), p, 0.05);
          const o = 6 + n * 11; buf[o] = c.slot.get(id); buf.writeInt16LE(Math.round(p[0] * 50), o + 1); buf.writeInt16LE(Math.round(p[1] * 50), o + 3); buf.writeInt16LE(Math.round(p[2] * 50), o + 5);
          buf.writeUInt16LE(Math.round((p.m.yaw % 6.283 + 6.283) % 6.283 / 6.283 * 65535), o + 7); buf[o + 9] = p.m.ph === 'run' ? 55 : 0; buf[o + 10] = 0; n++;
        }
        buf[0] = 6; buf.writeUInt32LE(ms, 1); buf[5] = n; c.ws.send(Buffer.from(buf.subarray(0, 6 + n * 11)));
        if (Math.random() < 0.3) {                                                    // bots shoot too: ~6 shots/s per room, a third hit
          const s = [...c.bots][(Math.random() * c.bots.size) | 0], v = all[(Math.random() * all.length) | 0];
          shot(c, c.slot.get(s), botPos.get(s) || c.p, v.p);
          if (v.room === c.room && Math.random() < 0.33) c.ws.send(JSON.stringify({ t: 'h', s, v: v.id, d: HIT_DMG, hd: 0 }));
        }
      }
    }
  }, 50);
}

(async () => {
  const rows = [];
  for (const step of STEPS) {
    const groups = step.split('+').map(g => { const [mode, shape, hum, tight] = g.split(':'), [nRooms, size] = shape.split('x').map(Number); return { mode, nRooms, size, humans: Number(hum), tight }; });   // a+b: modes at once
    const size = (groups.find(g => g.mode === 'br') || groups[0]).size;
    const srv = TARGET ? { pid: 0, kill() {} } : spawn('taskset', ['-c', '0', process.execPath, ...(process.env.SRV_ARGS ? process.env.SRV_ARGS.split(' ') : []), new URL('./server.mjs', import.meta.url).pathname], { env: { ...process.env, PORT: String(PORT), BR_SIZE: String(size), BR_DROP: '600', QUIET: '1', MAX_BR: process.env.MAX_BR || '999', MAX_PLAYERS: '0', LOADTEST: '1' }, stdio: 'ignore' });
    await sleep(700);
    const clients = [];
    for (const { mode, nRooms, humans, tight } of groups) for (let r = 0; r < nRooms; r++) {
      const first = await fakeClient(mode, '', tight, true); clients.push(first);         // a new room (the server only allows that with LOADTEST=1)
      clients.push(...await Promise.all(Array.from({ length: humans - 1 }, () => fakeClient(mode, first.room, tight))));   // in parallel: over the internet one by one is slower than the 40 s BR drop
    }
    botPos.clear();
    const timer = drive(clients, clients);
    await sleep(3000);                                                                 // settle
    const s0 = await stats(), c0 = TARGET ? 0 : cpuOf(srv.pid), t0 = performance.now(), in0 = clients.reduce((a, c) => a + c.inB, 0);
    await sleep(SECS * 1000);
    const s1 = await stats(), c1 = TARGET ? 0 : cpuOf(srv.pid), dt = (performance.now() - t0) / 1000, in1 = clients.reduce((a, c) => a + c.inB, 0);
    const row = { step, players: clients.length, ents: s1.ents, cpu: TARGET ? null : +((c1 - c0) / dt * 100).toFixed(1), tickHz: +((s1.ticks - s0.ticks) / dt).toFixed(1), tickMs: +((s1.tickMs - s0.tickMs) / (s1.ticks - s0.ticks)).toFixed(2),
      outKBs: +((in1 - in0) / dt / 1024).toFixed(0), perPlayerKBs: +((in1 - in0) / dt / 1024 / clients.length).toFixed(1), inKBs: +((s1.inBytes - s0.inBytes) / dt / 1024).toFixed(0),
      sockKBs: +((s1.sockOut - s0.sockOut) / dt / 1024 / clients.length).toFixed(2),
      writesS: +(((s1.writes || 0) - (s0.writes || 0)) / dt / clients.length).toFixed(1),
      pktS: +((s1.packets - s0.packets) / dt / clients.length).toFixed(1),
      wireKBs: +(((s1.sockOut - s0.sockOut) / dt + (s1.packets - s0.packets) / dt * 68) / 1024 / clients.length).toFixed(1),   // socket bytes (after compression, with WS headers) + ~68 B TCP/IP+TLS per packet
      snapB: Math.round((s1.snapBytes - s0.snapBytes) / Math.max(1, s1.snaps - s0.snaps)),
      by: Object.fromEntries(Object.keys(s1.outBy).map(k => [k, +((s1.outBy[k] - (s0.outBy[k] || 0)) / dt / 1024 / clients.length).toFixed(2)]).filter(x => x[1] > 0.05)), memMB: s1.mem, hitsS: +((s1.hits - s0.hits) / dt).toFixed(0) };
    rows.push(row); console.log(JSON.stringify(row));
    clearInterval(timer); for (const c of clients) c.ws.terminate(); srv.kill(); await sleep(500);
  }
  console.table(rows);
  if (process.env.OUT) fs.writeFileSync(process.env.OUT, JSON.stringify(rows, null, 1));
})();

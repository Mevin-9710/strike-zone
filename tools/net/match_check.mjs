// Matchmaking under the battle royale cap (MAX_BR=1 here): a late BR player takes over a bot far from the humans, a BR quitter
// is replaced by a bot at their spot, extra BR players go to Team Deathmatch when no bot can be taken, and MAX_PLAYERS refuses.
//   node tools/net/match_check.mjs
import { createNet } from '../../game/net.js';
import { spawn } from 'node:child_process';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 8793, URL_ = `ws://localhost:${PORT}`;
const srv = spawn(process.execPath, [new URL('../../server/server.mjs', import.meta.url).pathname],
  { env: { ...process.env, PORT: String(PORT), QUIET: process.env.Q ?? '1', MAX_BR: '1', BR_SIZE: '12', BR_DROP: '1', MAX_PLAYERS: '6' }, stdio: 'inherit' });
process.on('exit', () => srv.kill());
await sleep(400);
let fails = 0; const ok = (c, what) => { console.log((c ? 'PASS ' : 'FAIL ') + what); if (!c) fails++; };
const adds = [];
const H = createNet(); H.handler = m => { if (m.t === 'add') adds.push(m.e); };
await H.connect(URL_, { mode: 'br', name: 'Host' }); H.send({ t: 'r', p: [116, 0.2, 116] });
ok(H.host && H.mode === 'br', 'first BR player hosts a new BR');
const bots = () => [...H.ents.values()].filter(e => e.bot);
const place = near => H.send({ t: 'b', l: bots().map((b, i) => near ? [b.id, 116 + i, 0.2, 118, 0, 0, 0] : [b.id, 116 + Math.cos(i) * 90, 0.2, 116 + Math.sin(i) * 90, 0, 0, 0]) });
const hb = setInterval(() => { H.sendState(performance.now() / 1000, { x: 116, y: 0.2, z: 116 }, 0, 0, 0, 'vex_p9', true); }, 100);
place(false); await sleep(1500); place(false);                                      // drop window (1 s) over, bots spread far out
const L = createNet(); L.handler = () => {};
await L.connect(URL_, { mode: 'br', name: 'Late' });
ok(L.mode === 'br' && L.room === H.room && L.lateJoin && L.lateJoin.p[1] > -20, `late BR player takes a bot's place (${L.lateJoin && L.lateJoin.p.map(v => v.toFixed(0))})`);
const dHost = L.lateJoin ? Math.hypot(L.lateJoin.p[0] - 116, L.lateJoin.p[2] - 116) : 0;
ok(dHost > 40, `taken bot was far from the humans (${dHost.toFixed(0)} m)`);
ok([...L.ents.values()].length === 12, `room still has 12 entities (${L.ents.size})`);
L.send({ t: 'r', p: [0, 0, 0] }); await sleep(300);
const lp = L.lateJoin.p; adds.length = 0; L.close(); await sleep(400);
const sub = adds.find(e => e.bot);
ok(sub && Math.hypot(sub.p[0] - lp[0], sub.p[2] - lp[2]) < 1, `a quitter is replaced by a bot at their spot (${sub && sub.name})`);
place(true); await sleep(300); place(true); await sleep(200);                       // every bot right next to the host: none can be taken
const T = createNet(); T.handler = () => {};
await T.connect(URL_, { mode: 'br', name: 'Extra' });
ok(T.mode === 'tdm' && /FULL/.test(T.note), `BR full -> Team Deathmatch with a note (${T.mode}: ${T.note})`);
const more = []; let full = false;
for (let i = 0; i < 6; i++) { const c = createNet(); c.handler = () => {}; try { await c.connect(URL_, { mode: 'tdm', name: 'P' + i }); more.push(c); } catch (e) { if (e.message === 'full') { full = true; break; } } }
ok(full && more.length === 4, `MAX_PLAYERS 6 refuses the 7th player (${more.length} more joined)`);
clearInterval(hb); for (const c of [H, T, ...more]) c.close(); srv.kill();
// load budget: LOAD_MAX 8 units (BR room of 12 = 1 human + 11 bots at 0.15 = 2.65; a TDM room 0.5 + 7 x 0.15 = 1.55; each more human +0.35 / +0.85)
const srv2 = spawn(process.execPath, [new URL('../../server/server.mjs', import.meta.url).pathname],
  { env: { ...process.env, PORT: String(PORT + 1), QUIET: '1', BR_SIZE: '12', LOAD_MAX: '8' }, stdio: 'inherit' });
process.on('exit', () => srv2.kill()); await sleep(400);
const cs = []; let refused = 0;
for (let i = 0; i < 20; i++) { const c = createNet(); c.handler = () => {}; try { await c.connect(`ws://localhost:${PORT + 1}`, { mode: i < 2 ? 'br' : 'tdm', name: 'L' + i }); cs.push(c); } catch (e) { if (e.message === 'full') refused++; } }
const st = await (await fetch(`http://localhost:${PORT + 1}/`)).json();
ok(refused > 0 && st.load <= 8 && cs.length >= 8, `LOAD_MAX 8: ${cs.length} joined, ${refused} told full, load ${st.load}`);
for (const c of cs) c.close(); srv2.kill();
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);

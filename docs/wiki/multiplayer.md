# Online multiplayer
Phase 1 (28 Nov 2026): online Team Deathmatch + Hold the Hill, 4 v 4, real players + bots. Details and how to run the server: `server/README.md`. Decisions: own Node + WebSocket server, server-checked hits, bots clearly labelled, no text chat, order TDM -> Hold the Hill -> battle royale (up to 50).

## How it fits together
- `server/server.mjs`: rooms, bot fill, HP/kills/scores/clock, hit checks.
- `game/net.js`: socket + snapshot interpolation.
- `game.js` section "online": netStart/netSetup/netOnMsg. Puppets are `Enemy` objects with `e.net = true` (no AI, driven by snapshots). Host runs bot AI (`DM.roster` entries carry `nid`).
- Turning it on: `?mp=wss://host` for a test, `mpUrl` in `remote-config.json` for everyone.
- Test: `cd tests && node mp.cjs` (needs `cd server && npm install` once).

## Battle royale + network (28 Nov 2026)
- Mode `obr` on Island Ring, 50 slots, one life, zone, loot. See DEV-LOG "Online battle royale" and "Battle royale scaled to 50".
- Drop (30 Nov 2026): everyone starts on a drop ship that crosses the island (`game/drop.js`, game.js "BR drop"), jumps with SPACE / JUMP (auto-jump at the end), skydives, glider at 30 m, lands. Same ship on every client (round seed + server `br.el`); you spawn on the server when you jump. Host bots ride, jump near spread-out landing spots and glide in. Test: `tests/br_drop.cjs`.
- Wire format (all in `server/server.mjs` comments, "binary snapshots" and "binary uploads"): per-player snapshots at 15 Hz (`SNAP_HZ`), delta coded, entities as 1-byte room slots, only what changed, by distance (under 50 m every tick, under 120 m every 2nd, else every 4th). Shots ride inside the shooter's record; damage is a 7-byte binary message, in BR only to players nearby. All messages for a player go out in one packet per tick.
- Smoothness (`game/net.js` `pose`): positions carry the time they were captured on the sender; the drawn clock is slewed (no jumps); the delay per entity covers the sample spacing plus the whole capture-to-screen lateness (mean + 2.5 sd, or 80% of the worst in the last 4-8 s), grows fast and shrinks slowly; when samples run out the puppet keeps going up to 0.1 s.
- Server line of sight: `server/los.mjs` + `server/maps.json` (re-export with `tools/export_server_maps.cjs` after map changes). Test: `node tests/los.cjs` (no browser). Never trim the boxes: walls are rows of touching boxes and any trim opens slits shots go through.
- Capacity: `node server/loadtest.mjs` (table in `server/README.md`). 50 humans in one BR match: about 3.3 KB/s per player on the wire (was ~50 KB/s in phase 1), 8% of one CPU core. Eliminated BR players get no records after the 4 s kill cam; mid-range players behind walls go at the far rate; the host gets no records of its own bots and sends unchanged bots as a slot list.
- Tests: `tests/mp.cjs` (includes a smoothness check of a walking player), `tests/br.cjs`. Benches: `tools/net/` (jitter/stall proxy, smoothness with two browsers or a node walker, shot direction check, 50-slot decode check, hit rewind check).

- Loot (1 Dec 2026): 36 chests + 240 floor items (guns in 5 rarities, medkits, shields), death boxes with the victim's best gun (server `drop`), E to swap for a worse gun. BR damage x0.5 (`BR_DMG`), shields soak full hits. Keep-alive every 4 s off the frame loop, server timeout 30 s, a dropped player rejoins a match once. Tests: `tests/br_loot.cjs`, `tests/br_stall.cjs`.

## Capacity matchmaking (29 Nov 2026)
- Load budget (`LOAD_MAX`, 90 on Render free): new BRs open while they fit; past that a BR player takes over a bot in a running BR (spot, health, armor, a rifle), else goes to TDM with a note, else "servers full". BR quitters' slots go first to the longest-waiting player sent to TDM (moved over at the quitter's spot/health/armor), only then to a bot; waiting players also join the next drop; a BR with no human left ends at once. Details and measured numbers: `server/README.md` "Matchmaking under load". Tests: `tools/net/match_check.mjs`, `tests/br_late.cjs`.

## Free For All + Gun Run (30 Nov 2026)
- Modes `odm` / `ogun` (server `ffa` / `gun`): 8-player solo rooms (each entity its own team), respawns, bots keep the room full, the server ends the round (FFA first to 20, Gun Run a kill with gun 10) and names the winner. Gun Run hits are checked against the shooter's ladder gun. Client: `netSoloSetup` in game.js. Test: `tests/mp_solo.cjs`.

## Next
- Reconnect after a dropped connection, invite links tested on CrazyGames, 16-player rooms.

## One mode list, online PvP only (30 Nov 2026)
- Mevin: each mode exists ONCE and it is the online one. No "Online X" next to "X", no offline mode. Bots only when no real players are found.
- Lobby: the SELECT MODE button above PLAY opens `#modeMenu` (game.js `modeMenu`, styles at the end of ui26.css, Blastline design system): BR, TDM, Hold the Hill, FFA, Gun Run. Mode keys `br/tdm/hill/dm/gun` (`setModeKey` still accepts the old `o`-prefixed keys). Pause menu shows the same list.
- PLAY / rematch / mode switch / first launch all go through `playMatch` -> `netStart`: join the server room for the mode, wait up to `RC.mmWait` s (default 8) for another real player (`netFindPlayers`). Found: the online match (server bot slots filled, the host runs the original single-player `Enemy` AI). Nobody found, server down or full: the original single-player match for that mode against the original bots (`dmStart`, all old tuning: grace, ease, ramp, red boost, rampage). BR has no single-player version, so it always uses the server room (you host the bots).
- Online fill bots now use the single-player power curve (`G.dmPower`: level of the host, at least the old fixed level 5) and the same TDM ramp + comeback boost (the red-only boost stays offline).
- Builds without a server URL (offline `MP_URL=0` builds) show the four non-BR modes and play them vs bots.
- Tests: `tests/mp_pvp.cjs` (two clients find each other, alone -> bots, server down -> bots). `__game.netStart(k)` joins directly without the search (server tests); `__game.play(k)` is the real PLAY path.

## No-bots rooms (CrazyGames build, 4 Dec 2026)
- Client sends `nb: 1` (and `quick: 1` unless joining by room id). The server keeps these rooms apart from the bot-filled web rooms: no bot fill ever, state `wait` until `NB_MIN` (default 2) humans, then `newRound`; below `NB_MIN` mid-round (BR: only during the drop) it goes back to `wait` and broadcasts `{t:'wait', n, need, online}`.
- Quick play picks the busiest joinable no-bots room of any mode (ties: the asked mode), else a new room of the asked mode.
- Every room broadcasts `{t:'jn', j}` when its joinable state changes (CrazyGames `updateRoom.isJoinable`).
- Client side: `NOBOTS` in game.js (`window.BLASTLINE_NOBOTS`, `?nobots=1`), warm-up range = game/warmup.js on Lantern Canal (`RC.warmMap`, `RC.warmFwd`). Test: tests/mp_nobots.cjs.

## CrazyGames build: bots are back (9 Dec 2026)
- Mevin: "the cg build has no bots, add bots in the new build (use the same bot and ai in the web version)". `tools/build_dist.sh` now defaults to `NOBOTS=0` + injects `window.BLASTLINE_CG_BOTS=1`; the GH upload workflow builds with `NB: '0'`.
- `CG_BOTS` in game.js: PLAY joins the mode's server room immediately and skips `netFindPlayers` (the web build's up-to-8 s wait). The room is bot-filled by the server, the host client runs the same single-player `Enemy` AI, so a solo player fights 4v4/8/50 bots from the first second; real players join the same room any time and bots step aside.
- The no-bots warm-up build is still available (`NOBOTS=1 bash tools/build_dist.sh`, `?nobots=1`). Server down / full still falls back to the offline bot match. Test: tests/mp_cgbots.cjs.

# Blastline online server

One small Node process (`server.mjs`, only dependency: `ws`). It runs the rooms for online Team Deathmatch, Hold the Hill, Free For All, Gun Run and Battle Royale.

## What it does
- **Rooms of 8 (4 v 4).** A player who presses PLAY drops straight into a running room of that mode (the fullest one first, so people meet). No room? A new one starts at once.
- **Bot fill.** Every team always has 4 members. Empty slots are bots, named with a `[BOT]` tag. When a player joins, a bot on their team steps out; when a player leaves, a bot takes the slot.
- **Who runs the bots.** The player who has been in the room longest (the "host") runs the bot AI in their game and streams the bots to the server. If the host leaves, the next player takes over.
- **Server-checked hits.** Your game says "I hit X for N damage"; the server checks the damage fits the gun, the range is possible, and the fire rate is real, then applies it. The server owns everyone's health, kills, team scores, the clock and Hold the Hill scoring.
- **Rounds.** 5 minutes, or first team to 40 kills (TDM) / 100 hill points. After 12 s on the end screen the same room starts the next round on a new map (CrazyGames: the same group keeps playing).
- **Free For All / Gun Run.** Rooms of 8, everyone for themselves, respawns, bots keep the room full. FFA: first to 20 kills or most kills after 5 min. Gun Run: every kill moves you to the next of 10 guns (the server checks you shoot with yours); a kill with the last gun wins.
- **Battle royale** (Island Ring map): 50 players by default (`BR_SIZE` to change it), everyone for themselves, one life each. Bots fill only during the first 40 s, the drop. The server runs the shrinking zone (5 phases) and its damage, the loot pickups (first come first served), armor and the placement. The round ends when one player is left.
- `GET /` on the same port returns `{ ok, players, rooms }` (the lobby shows "N ONLINE").

## Run it locally
    cd server && npm install && npm start          # ws://localhost:8787
    open http://localhost:8765/index.html?mp=ws://localhost:8787    (game served with python3 tools/serve.py)

## Run it on a VPS (1 CPU / 1 GB is fine for testing)
Ubuntu or Debian, then one command:

    curl -fsSL https://raw.githubusercontent.com/Mevin-9710/strike-zone/main/server/setup-vps.sh | sudo bash

(Before the PR is merged, use the branch name: `.../strike-zone/claude/project-thread-vvbk6z/server/setup-vps.sh | sudo bash -s -- claude/project-thread-vvbk6z`.)

It installs Node + Caddy, runs the server as a service that restarts itself and starts on boot, and sets up HTTPS on `<your-ip>.sslip.io` (free certificate, no domain needed; browsers need `wss://` because the game page is `https://`). At the end it prints the server URL. Re-run the same command to update.

Then point the game at it:
- to test: open the game with `?mp=wss://<your-ip>.sslip.io`
- for everyone: set `"mpUrl": "wss://<your-ip>.sslip.io"` in `remote-config.json`

## Run it on Render (no server to look after)
`render.yaml` at the repo root is a Render Blueprint for this folder. Render dashboard > **New** > **Blueprint** > pick this repo and branch > **Apply**. Render builds `server/`, gives it `https://blastline-server.onrender.com` (or a name with a suffix if taken) and checks `GET /` for health. WebSockets need no extra setup.

Then point the game at it: `?mp=wss://blastline-server.onrender.com` (a bare host also works: `?mp=blastline-server.onrender.com` adds `wss://`), or `"mpUrl"` in `remote-config.json` for everyone.

Which Render plan:
| Plan | CPU / RAM | Sleeps? | Good for |
|---|---|---|---|
| Free | 0.1 CPU / 512 MB | yes, after 15 min with no traffic; the first visitor waits about 1 min | testing with friends |
| Starter ($7/month) | 0.5 CPU / 512 MB | no | public play: about 5 full 50-player BR matches (8% of a core each) or ~40 TDM rooms |

One 50-human BR match needs about 8% of a full core, which is close to all of the free plan's 0.1 CPU, so a full free-plan BR can stutter. RAM is fine on both (about 95 MB per busy server). Bandwidth: about 13 MB per BR player per hour. Free and Starter both include outbound bandwidth each month (see Render's pricing page); 100 GB is about 7,700 BR player-hours. Every deploy restarts the server and drops running matches, so `buildFilter` only redeploys when `server/` changes.

## Useful commands on the VPS
    journalctl -u blastline -f       # live log (joins, leaves, rejected hits)
    systemctl restart blastline      # restart
    curl https://<your-ip>.sslip.io  # health + player count

## Capacity (load test, server pinned to 1 CPU core)
    node server/loadtest.mjs        # simulated players; prints CPU, tick time, memory and bandwidth per step

| Load | CPU (1 core) | RAM | Per player, on the wire* |
|---|---|---|---|
| 1 BR match, 50 humans | 8% | 94 MB | 3.3 KB/s |
| 1 BR match, 50 humans, players getting eliminated | 8% | 95 MB | 2.5 KB/s |
| 1 BR match, 10 humans + 40 bots | 3% | 78 MB | 2.3 KB/s |
| 12 BR matches (120 humans + 480 bots) | 19% | 123 MB | 3.2 KB/s |
| 25 TDM rooms of 8 (100 humans) | 11% | 96 MB | 1.5 KB/s |
| 29 Nov, compression off: 2 BRs, 100 humans | 8.8-9.4% | 99 MB | 2.8 KB/s |
| 29 Nov: 2 BRs, 25 humans + 25 bots each | 5.9% | 90 MB | 2.3 KB/s |
| 29 Nov: 4 BRs, 10 humans + 40 bots each | 5.4% | 95 MB | 2.0 KB/s |
| 29 Nov: 25 TDM rooms of 8 (200 humans) | 9.8% | 89 MB | 1.6 KB/s |
| 29 Nov, mixed: 2 BRs (25 humans each) + 6 TDM + 4 Hill rooms of 8 = 130 humans | 10.3% | 100 MB | 2.3 KB/s |

So on Render free with `LOAD_MAX` 90: about 90 players if all play BR (more if the BRs are part bots), about 120 in a typical
mix, about 180 in TDM / Hill only. Past that, players are told the servers are full instead of everyone's game stuttering. Fake BR players in multi-room steps now get a room of their own (`fresh`, only with
`LOADTEST=1`); before 29 Nov a step like `br:4x50:10` really put 40 humans in one room.

*bytes the server's sockets really write (compressed, with WebSocket headers) plus 68 bytes of TCP/IP headers per packet
(at most 15 packets a second); TLS (wss) adds about 22 bytes more per packet (+0.3 KB/s). Fake players run, stand, jump and
shoot about 3 times a second (more than real players), all within 80 m of the island centre (a late-game zone).
A BR player costs about 13 MB per hour of play. Same load on the phase-1 server (db2ec03): 37 KB/s of messages in about 190
packets a second, about 50 KB/s on the wire (180 MB per hour).

Bandwidth settings (env): `SNAP_HZ` (default 15 snapshots a second; 12 saves about 17% and still measures smooth, with ~0.07 s
more delay on other players; 10 saves about 29% but starts to look less smooth). Compression is off by default since 29 Nov; `PMD=1` turns it on
(costs about 5% of a core per 50 players, saves about 7% of bytes). `HIT_DMG=20 node loadtest.mjs`: fake hits kill.

## Matchmaking under load (29 Nov 2026)
`LOAD_MAX` is the CPU budget in load units (100 is about 10% of one fast cloud core; on Render it defaults to 90, because the
Render load test ran 2 full BRs (about 100 units) at only 14.5 Hz; elsewhere it is off). A BR human costs about 1 unit, a TDM / Hill human 0.5, a bot 0.15
(measured, table below). A BR player goes to the first of these that fits the budget:
1. a BR still in its drop window (takes a bot's slot);
2. a new BR (up to `MAX_BR`, default 8 with a budget, else 2);
3. a running BR (zone phase 0-1, at least 8 alive): they take over the bot farthest from every human (not hurt in the last 4 s,
   40+ hp), with its spot, health and armor plus a rifle; the client says "JOINED A MATCH IN PROGRESS";
4. Team Deathmatch (the client says "BATTLE ROYALES FULL · JOINED TEAM DEATHMATCH");
5. otherwise `err full` ("SERVERS FULL · PLAYING VS BOTS" offline).
Players sent to TDM because the BRs were full are remembered as waiting (longest first; only clients that send `mv: 1`, so
old builds are never moved). A BR player who quits after the drop (zone phase 0-1, enough alive) gives their slot to the
longest-waiting player: the server moves them out of their TDM room into the BR at the quitter's spot with the quitter's health
and armor (a second `welcome` with `moved: 1`; the game switches rounds on the fly and says "A BATTLE ROYALE SLOT OPENED"). Only
when nobody is waiting does a bot take the quitter's place (which a late player can take over again). Waiting players are also
pulled into a BR when its next drop opens or a new BR opens. Test knobs: `TAKEOVER=0` (no bot takeovers), `BOT_HITS=0`. A BR with no human left alive ends at once, so its room starts the next drop sooner. `MAX_PLAYERS` (default 0
= off) is a hard cap on players. `GET /` reports `load` and `loadMax`. Tests: `node tools/net/match_check.mjs`, `tests/br_late.cjs`.

## Line of sight
Hits are refused when walls block every line from the shooter to the victim (`los.mjs`, colliders in `maps.json`). After changing a map, rebuild it: `python3 tools/serve.py & node tools/export_server_maps.cjs`.

## Limits (planned next)
- Bot abilities (smoke, flash) only show for the host.
- One host client still runs all bots of a room; in a 50-player BR with few humans that is 40+ bots on one device (far bots think less often to keep it light).

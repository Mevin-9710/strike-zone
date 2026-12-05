# BR preview recorder (CrazyGames preview videos, Dec 2026)

Records the online Battle Royale smoothly in the cloud (no GPU): the server runs on a virtual clock (`vclock.mjs`,
`--import`ed into `server/server.mjs`) and the page on Playwright's paused clock; each video frame advances both by
1/30 s, then takes a screenshot. CSS animations are slowed by CDP `Animation.setPlaybackRate` to match.

1. `python3 tools/serve.py` (static site on :8765), `cd server && npm install` once.
2. `node tools/br-preview/record.cjs` (env: `W H` 2560x1440, `P` ms per frame 1500, `FIGHTS` 6, `FSEC` 3, `OUT`,
   `SKIP=lobby,ride,glide` to skip shots while testing; `W=960 H=540 P=450` for a quick test). ~25 min at full size.
   Shots: lobby (home screen, SELECT MODE, Battle Royale, PLAY), ride (doors open, jump), glide, fight1..N
   (loots a machine gun + shield, then `__engage()` teleports next to a grounded bot; each fight is a cut).
3. Pick trims in `spec.json` (covers must be the 16:9 / 2:3 covers; portrait crop x per clip, 0..1600 of 2560),
   then `python3 tools/br-preview/make_video.py tools/br-preview/spec.json` -> video_landscape.mp4 (1920x1080) +
   video_portrait.mp4 (1080x1620), no audio, opens on the cover. CG: 15-20 s, <= 50 MB.

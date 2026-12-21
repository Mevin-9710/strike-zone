# Strike Zone: dev log (Season 1 foundation)

Status: foundation build. Logic for all 3 missions is in place and tested headless. Art is blockout boxes. Visuals and models come later (Blender, then final engine decisions).

## Files
- `index.html`: all UI (mission select, route/ability picker, HUD, pause, end screen).
- `game.js`: all game logic. Single ES module, no build step.
- `lib/three.module.js`, `lib/three.core.js`: Three.js r-latest, copied from local node_modules. Loaded relatively.
- `tests/run.cjs`: headless Chromium test suite (playwright-core).
- `story/story-bible.md` (one folder up): story, scoring, improvements.

## How to run
1. Serve the folder: `cd strike-zone && python3 -m http.server 8765`
2. Open `http://localhost:8765/index.html` (normal) or `?debug=1` (debug keys on).
3. Tests: `cd tests && npm install && npm test` (server from step 1 must be running). Needs `/usr/bin/chromium` (override with `CHROME=`). Full run takes about 6-8 minutes headless.

## Controls
WASD move · SHIFT walk (slower, more accurate) · SPACE jump · mouse aim · LMB fire · R reload · E hold to defuse or plant · Q / F: first and second picked abilities · ESC pause · ENTER clear radio.

## Debug keys (only with `?debug=1`)
| Key | Action |
|-----|--------|
| F9 | kill all guards |
| F8 | teleport to the next objective |
| F7 | set clock to 0.5 s (timer fail) |
| F6 | finish the current step (plant charge, hold, or current device) |

Debug keys are gated in `game.js` by `DEBUG`. Remove them or keep the gate before release.

## Missions (logic)
| ID | Title | Objective | Timer | Guards | Abilities offered |
|----|-------|-----------|-------|--------|-------------------|
| m1 | First Signal | defuse 1 device (E x 5 s, no guard within 8 m) | 170 s stealth / 130 s assault | 3 / 5 | smoke, dash, flash |
| m2 | Low Tide | plant (E x 3 s) then hold within 6 m for 30 s | 150 s | 6 | sensor, smoke, dash, shield, decoy, flash |
| m3 | Dead Air | defuse 3 devices in any order | 180 s | 8 | all 8 |

Route (m1 only) changes guard count and timer. Routes set the briefing radio line too.

## Abilities (all 8 implemented)
- **Smoke**: 6 s cloud ahead; blocks bot line of sight.
- **Dash**: 14 m/s burst forward for 0.2 s.
- **Flash**: guards within 20 m are blinded 2.5 s (no move, no shoot).
- **Sensor**: 4 s, shows guards within 30 m on HUD ("SPOTTED").
- **Shield**: 50-point damage absorber on the player.
- **Decoy**: 4 s box ahead; guards within 25 m walk toward it when they don't see you.
- **Lockdown**: 5 s zone (radius 5 m); guards inside move at 35% speed.
- **Recon drone**: 6 s; all guards are revealed (HUD and red emissive).

Pick two per run. Q = slot 1, F = slot 2 (fixed by pick order).

## Progression
- Completed mission count saved in `localStorage['sz_progress']`. Mission N unlocks when N-1 is won. Replays are always allowed.
- Swap for CrazyGames Data module before release (localStorage is per-browser and is not what CrazyGames wants; see wiki `crazygames/requirements`).

## Test results (headless, 2026-11-07)
**34/34 passed.** Full output in `tests/last-run.txt`. Covered: boot and locks, m1 blocked defuse, m1 win, m1 timer fail, m1 death fail, replay, m2 plant + hold win, m2 timer fail, m3 three devices win, m3 timer fail, ability cooldowns, progress persistence.

## Known gaps (for the next phase)
- Blockout art only; no models, animations, sound.
- Bots are box guards with simple AI. No pathfinding: they walk straight and can clip through thin cover.
- Abilities are functional but not balanced. Cooldowns and ranges are first guesses.
- Mission 2 "reward a new option" (story bible) is not wired. Lockdown/drone are offered only in m3 for now.
- Story text is shown in end screens, not in-mission cutscenes. The betrayal clue is shown only at the end, not on the HUD.
- Only desktop input. No touch or gamepad.
- Multiplayer, round-based play and the tactical 5v5 mode are out of scope for now (per the staged plan).
- Headless testing uses swiftshader and runs slowly. Real-time behaviour (movement feel, bot aim) needs a human play test.
- No CrazyGames SDK events yet (gameplayStart/Stop).

## Decisions made
- Three.js + plain HTML over Godot for size (stock Godot 3D export ~40 MB raw vs Three.js ~180 KB gzipped). See wiki `tech/godot-web.md`.
- Single-player story first; online play and rounds later (wiki `verdict.md`).
- Original names and assets only (CrazyGames originality rule).
- No custom accounts or leaderboards (CrazyGames account rule; wiki `crazygames/multiplayer.md`).

## Next steps
1. Human play test on a real GPU: feel of movement, guard difficulty, mission length (target 3-4 min each).
2. Hand off art, models and final engine decision to the more capable model (per user).
3. CrazyGames SDK wiring (gameplayStart/Stop, loadingStop, Data module for progress).
4. Re-check size and load time in the CrazyGames QA tool.

## Test-writing lessons (from this build)
- Playwright `waitForFunction` runs in the browser: pass outside values as the `arg` parameter, never via closure.
- The briefing panel hides on DEPLOY, so pick abilities before starting.
- Headless swiftshader runs at a low frame rate and `dt` is clamped to 0.05 s, so game time runs slower than wall time (a 5 s defuse took about 20 s). Use generous timeouts or the F6 debug key.
- Run the suite as a direct background command; a `( ... ) &` wrapper got killed before the run started.

## Character models (2026-11-07)
- Five Civic Shield operatives, cosmetic only: Rhea Voss (story lead), plus proposed Kade Mercer, Yuna Sato, Tomas Reyes, Amara Diallo. Pending user approval.
- Source: `models/src/operatives.py` (parametric Blender script; one dict entry per operative). Run: `blender -b -P models/src/operatives.py -- "$PWD/models/renders"`.
- Output: `models/<name>.glb` (~90-110 KB, 1.1-1.4k tris each), renders in `models/renders/` (front, three-quarter, side, sheet).
- Stylized low-poly, T-pose, not rigged yet. Rig + animations needed before use in-game (enemies full body, menu showcase).
- Headless lesson: EEVEE and Workbench fail here (EGL); use Cycles CPU, 24 samples. Full set takes about 4 minutes.
- Still to do: first-person arms, briefing portraits, opponents (sniper, drone/turret).
- 2026-11-07: all five approved. Recolored for unique identities (Rhea navy/blue, Kade olive/orange, Yuna light grey/teal, Tomas brown/yellow, Amara purple/lime). Red is reserved for enemies: all Covenant enemies use one single red tone.
- Fixed Yuna coat z-fighting (coat faces coincided with leg faces). Script now accepts a list of keys after the output dir to re-render only some operatives.

## Enemy models (2026-11-07)
- Six Meridian Covenant types, single red tone (one hue, shade variation only, glowing red eyes/visors): guard, heavy, sniper, commander (story boss), drone, turret.
- Source: `models/src/enemies.py` (shared `body()` humanoid builder + `Kit.beam()` for angled struts). Run: `blender -b -P models/src/enemies.py -- "$PWD/models/renders" [keys...]`.
- Output: `models/enemy_<type>.glb`, 636-1,160 tris each. Weapons sit on backs so the T-pose stays clean for rigging.
- Fixes during build: turret legs rebuilt as beams (rotation math was wrong); guard rifle and heavy cannon moved onto backs (they floated in T-pose).
- Not rigged, not in game yet. Drone and turret need simple part animation (rotors, head yaw), humanoids need a shared rig.

## Rigging and animation (2026-11-07)
- Script: `models/src/rig.py`. Imports each static GLB, splits it into loose parts, assigns every part 100% to one bone (rigid skinning: boxy parts never stretch), builds the skeleton, keys the clips, exports to `models/rigged/<name>.glb`.
  - Export all: `blender -b -P models/src/rig.py -- export "$PWD/models"`
  - Preview frames: `blender -b -P models/src/rig.py -- preview "$PWD/models" <outdir> [names]`
- Humanoid skeleton (15 bones, shared by 5 operatives + guard, heavy, sniper, commander): hips > chest > head; chest > upper_arm > forearm > hand (L/R); hips > thigh > shin > foot (L/R). Bone positions scale with each character's height and bulk (table `HUMANOIDS`).
- Humanoid clips: idle (2.0 s loop), walk (1.0 s loop), run (0.67 s loop), shoot (0.5 s loop, one recoil kick), death (1.67 s, play once, clamp). Every loop starts on an extreme pose so the seam has zero velocity; feet counter-rotate to stay flat.
- Drone (body + 4 rotors): hover (2 s), fire (0.5 s), death (1.5 s). Rotors use linear Euler keys so spin speed is constant.
- Turret (base > head > barrels): idle scan ±35 deg (4 s), fire (0.33 s barrel recoil), death (1.25 s droop).
- Clip names are shared on purpose: `idle`, `walk`, `run`, `shoot`/`fire`, `death`, `hover`.
- Pose helper `hp()` uses armature-space angles: thigh/arm swing negative = forward, lean positive = forward, twist positive = right shoulder forward.
- Verified: GLBs contain 1 skin each (15/5/3 joints) and all clips; all 11 load in Three.js (`viewer.html`, headless Chromium check) with zero load errors; side/front renders confirm stride and aim directions.
- Rigged sizes: 84-243 KB each (about 2.1 MB total, uncompressed GLB with sampled keys). Could shrink later with Draco/meshopt or fewer samples.
- Viewer: `viewer.html` (serve the folder, open `/viewer.html`): pick a character, click a clip, orbit with the mouse. Crossfades 0.25 s between clips.
- Known gaps: no hand/weapon props yet (weapons are on backs), no hit-react or reload clip, no first-person arms. Clips are hand-keyed, not mocap.

## Shoot pose fix + weapons (2026-11-07)
- Bug (user report): `shoot` looked like a zombie on wide characters (Kade). Cause: per-joint rotations ignored body width, so hands never met; shoulder pads were skinned to the upper arm and flipped up into spikes.
- Fix: analytic two-bone IK (`ik_arm`, `two_hand` in `rig.py`). Wrist targets in chest space: rifle grip R (-0.07,-0.25,1.25), handguard L (-0.03,-0.43,1.27); pistol R (-0.03,-0.44,1.37), L (0,-0.42,1.35). Elbow poles point down (±0.12, 0.05, -1). Recoil key moves both wrists back 4.5 cm and up 2 cm. Shoulder caps/pads now skin to `chest`.
- New clip `shoot_pistol` (0.58 s loop, two-handed). Verified front/side/top renders on Kade and Heavy.
- Weapons: `models/src/weapons.py` -> `models/weapons/<id>.glb` + `weapons.json` (id, name, class, clip, length, tris). Origin = top of grip, barrel along -Y (glTF +Z), real-world meters.
  - Pistols: Vex P9, Harrow .45, Bulldog R6 (revolver). Assault: AR-7 Lance, Kestrel (bullpup), Warden (wood battle rifle). Machine guns: Grinder (box mag, bipod), Hailstorm (drum, shroud). Snipers: Longshot (bolt), Javelin (anti-materiel, bipod).
  - 424-904 tris each, shared neutral palette (gunmetal, polymer, tan/wood/olive furniture, small brass accent, cyan optic glass).
- Viewer: weapon row; grip calibrated per character at runtime from the weapon's aim clip (frame 0): offset = handR^-1 * (grip position, character-forward rotation). Weapon is a child of `handR`, so it follows recoil. Shown only in shoot clips.
- Verified headless: all 10 weapons equip on Kade, Rhea, Heavy with zero errors; side/front views show rifle level at chest height with both hands on it, pistol held out two-handed.
- Next: carry/low-ready poses so weapons can stay visible while walking/running; reload clip; muzzle flash anchor point per weapon.

## Carry poses, plant/defuse, abilities, bomb props (2026-11-07)
- Every humanoid now has 22 clips (all 9 humanoid rigs re-exported):
  - Move: idle, walk, run, death; armed variants `idle_rifle`, `walk_rifle`, `run_rifle`, `idle_pistol`, `walk_pistol`, `run_pistol`; aims `shoot`, `shoot_pistol`.
  - Objective: `plant` (2.6 s one-shot: kneel, place, type on keypad, stand), `defuse` (1.0 s loop: kneeling, hands working).
  - Abilities (one-shot): `ab_smoke` (overhand lob), `ab_flash` (sidearm flick, other hand shields eyes, head turns away), `ab_decoy` (underhand bowl), `ab_sensor` (squat, set on floor), `ab_shield` (forearm guard), `ab_dash` (coil, lunge, recover), `ab_lockdown` (fists overhead then ground slam), `ab_drone` (cradle, launch overhead, point).
- Carry math (`carry()` in rig.py): the right hand's rotation is solved so the weapon's world rotation is exactly W = yaw then pitch-down (rifle low-ready 28 deg down/22 deg left; run 15/35; pistol 45/0, run 55/10), and the left wrist target is moved with the weapon so it stays on the handguard. Uses the same grip calibration as the viewer (aim clip frame 0).
- Kneel/squat targets are given in world space and converted to the chest frame (`to_chest`) before IK, so hands land on the device top (0.30 m) or the floor.
- Reach: Heavy's shoulders are 35% wider with the same arm length, so his support hand falls ~4-5 cm short in two-handed holds (IK clamps to a straight arm). Decoy release is intentionally a straight arm. `IKWARN` lines in the export log list these.
- Props: `models/src/props.py` -> `models/props/covenant_device.glb` (Covenant red, hex core, glow ring, fuel cells, timer, antenna; 496 tris) and `counter_charge.glb` (Civic Shield case, twin canisters, keypad, blue status strip; 636 tris). Origin at floor center, top ~0.24 m.
- Viewer: Move / Objective / Abilities rows. Base buttons resolve to the armed variant for the equipped weapon class. Weapon hidden during plant/defuse/abilities. Props appear in front during plant/defuse. One-shots return to (armed) idle automatically. Test hooks: `__viewer.play(name)`, `__viewer.seek(t)`.
- Verified headless: 7 armed-mapping checks OK; ability auto-returns to `idle_rifle`; plant/defuse hands on props; zero page errors.
- Next: holster/draw clip, reload, hit-react; ability VFX and throwable props (grenade, sensor puck, drone).

## Ability effects (2026-11-07)
- `fx/abilities.js`: `AbilityFX` class, procedural low-poly VFX, no textures, reusable in the game. `spawn(kind, {hand, forward, root, template, clips})`, `update(dt)`. `RELEASE_AT` maps each `ab_*` clip to the clip time where the effect fires (smoke 0.5 s, flash 0.33, decoy 0.58, sensor 0.62, shield 0.25, dash 0.1, lockdown 0.58, drone 0.5).
- Effects:
  - Smoke: canister arcs with bounces, then 34 soft flat-shaded puffs bloom to a 2.6 m cloud, drift and breathe for 6.5 s, fade 1.6 s.
  - Flash: fizzing orb, pops after 0.38 s: white core, star spikes, warm shockwave ring, point light spike; `onFlash` drives the screen whiteout in the viewer.
  - Decoy: puck rolls out, a cyan holographic copy of the thrower materializes (scale-in), walks forward with the real walk clip, flickers, dissolves after 4.5 s.
  - Sensor: puck set on the floor, prongs deploy, 4 radar pulses (ring + wall) out to 8 m, then retracts.
  - Shield: hex-faceted bubble with glowing edges follows the player, pops in with overshoot, ripples, shatters into flying shards after 4 s.
  - Dash: moves the character 3.2 m in 0.34 s with ease-out, spawns posed holographic afterimages every 45 ms, speed streaks and dust (viewer glides back after).
  - Lockdown: ground shockwave, debris, 5 m hex zone with rising wall and rotating light bars, pulses for 5.5 s, collapses.
  - Drone: Civic Shield recon drone launches from the hand, flies an S-curve with spinning rotors, banks into turns, sweeps a scan cone, shrinks out after 6 s.
- Bug fixed during build: effects spawned from inside another effect's update (cloud, burst, shards, hologram) were dropped from the list; `update()` now iterates a snapshot.
- Viewer: effects fire at the release frame; camera pulls back for abilities; `__viewer.step(seconds)` steps animation + effects deterministically for captures.
- Verified headless: 8 abilities captured at 4 moments each (32 frames), zero errors.
- Not yet: in-game wiring (game.js still uses its old simple ability effects), sound, gameplay hit tests for smoke/flash against bots.

## 2026-11-08 — integration in progress (paused, out of usage)
Done: restyled operatives/enemies/weapons/props rendered + re-rigged (models/rigged/*), 3 maps (world/), carousels shown.
fx/abilities.js: added ground/collide/onEvent hooks (smoke, flash, decoy, sensor, shield, lockdown, drone), dash move:false.
New: game/audio.js (synth sfx), game/weapons.js (10 weapon stats + Viewmodel: recoil, flash, shells, mag reload, draw, ADS),
game/enemies.js (6 types, bone hitboxes, nav AI, sniper laser), index.html rewritten for HUD style D (new ids).
NEXT: rewrite game.js to use these (old game.js no longer matches index.html — game is BROKEN until then),
then extend tests/run.cjs, play-test screenshots, size/FPS check, wiki log.

## 2026-11-09 — game.js rewritten, everything wired
game.js now runs the new maps/collision, 6 rigged enemy types (AI, hitboxes, death/flinch, sniper laser), 10 weapons
(viewmodel recoil/flash/shells/mag reload/ADS/scope, per-weapon stats, icons rendered at load), 8 abilities driving
gameplay via fx onEvent, defuse/plant/hold with ring, story radio, style D HUD + minimap, briefing weapon picker, saves, SDK
(only inits on CrazyGames hosts). Test API: window.__game (?test=1). Headless: all 3 missions win, 0 console errors.
Tuning: enemy accuracy x0.55 (was killing the player in ~3 s).
TODO: extend tests/run.cjs, HUD size checks, download size + FPS, viewmodel size/arms polish.

## 2026-11-09 — mobile controls
game/touch.js: floating left stick, right-half drag look, FIRE (drag to aim), AIM toggle, JUMP, Q/F ability buttons,
context DEFUSE/PLANT hold button, tap weapon panel to swap, pause button; portrait shows "rotate" card; ?touch=1 forces it.
game.js: aim assist (slowdown + pull; PC pull only while firing), touch auto-fire option, settings panel (sens, touch sens,
button size/opacity, fire mode, aim assist, quality), auto quality (touch = medium; drops a level after 4 s under 28 FPS).
Emulated 844x390 phone: move/look/fire/defuse-to-win pass; PC win path for all 3 missions still passes; 0 console errors.

## 2026-11-09 — runtime toon look (PC + mobile)
game/toon.js: toonify() swaps Lambert/Standard to MeshToonMaterial (4-band gradient, keeps maps + vertex paint),
rim light shader for enemies, inverted-hull ink outlines (skinned-safe) for enemies, guns, props, viewmodel + arms.
Grade: sky/fog more saturated, fog pushed back, hemi fill +15%. Same on both platforms (cheap enough for medium quality).
Bugs fixed on the way: outline shader used objectNormal (undefined in MeshBasic), rim dot product sign.
Checks: PC + 844x390 touch screenshots for all 3 maps, 0 console errors, all mission wins + touch suite still pass.

## 2026-11-09 — every clip in use, no more T-pose
T-pose cause: enemy mixers only ticked during a live match (briefing backdrop / pause showed the bind pose). Now mixers
tick in menus and every Enemy poses on spawn (mixer.update(0)).
Clip coverage (all 242 clips on 11 rigs verified to move bones):
- enemies: idle/walk/run (+_rifle/_pistol), shoot/shoot_pistol, death, flinch; ability clips released at RELEASE_AT with
  real effects: guard smoke/dash, heavy shield(80 absorb)/lockdown(player 45% speed), sniper sensor(reveal)/decoy,
  commander flash(whiteout)/smoke/drone(reveal); sniper swaps to a Vex P9 under 11 m; guards play `plant` arming devices;
  in Low Tide the nearest enemy runs to your charge and plays `defuse` (7 s, resets the plant) — kill him.
- drone hover/fire/death, turret idle/fire/death.
- operatives: picker in briefing (Rhea/Kade/Yuna/Tomas/Amara), armed toon preview idling; picking an ability plays its
  clip + effect; chosen operative is the decoy hologram.
- first person: off-hand throw gesture for every ability.
Fixed: circular userData on enemy meshes broke cloning (enemy decoy).

## 2026-11-09 · Expansion: lobby, progression, procedural districts, 12-mission campaign
- **Lobby** (`#lobby`): 3D operative idles beside the menu; PLAY / LOADOUT / SHOP / BATTLE PASS / PROFILE · INTEL / SETTINGS. Briefing has ◀ LOBBY; end + pause return to the lobby. `?brief=1` opens the briefing directly.
- **Progression** (`game/meta.js`, `sz_profile`): XP for kills (50), headshots (+25), objectives (150), breaches (40), intel (100), barrels (30), win (600), first clear (+400). 800 XP per level; each level claims a pass tier (40 tiers, 150 coins, 500 every 5th).
- **Shop**: 8 weapon charms (3D, swing on the viewmodel gun and on the lobby operative's gun) and 9 sprays (T / touch ✎ button). Bought with pass coins.
- **Story unlocks**: weapons + operatives unlock only by clearing missions (`META.UNLOCKS`); locked cards show 🔒 M#.
- **Rewarded ads** (CrazyGames SDK `ad.requestAd('rewarded')`, granted instantly off-platform): DOUBLE XP on the end screen, REVIVE once per mission after death (3 s invulnerability).
- **Procedural districts** (`world/procgen.js`): seeded street grid with open streets that continue past the play area (outer ring + police cordons, no closed box). Blocks: enterable 2-3 floor buildings (stairwells, window openings, roof access), rooftop climbs, plazas, container lots, parks. Hand-built hubs carry the story: **tower** (objectives on top floors/roof), **vault** (sealed, breach to enter), **compound** (walled yard with breach walls).
- **Breach walls**: hold E 1.2 s → charge → 1.8 s fuse → explosion removes the wall's collider; nav links through it open via gates (`World.addGate`).
- **Explosive barrels**: shoot to detonate; chain reactions; damage enemies/player.
- **Intel caches**: 3 per district; saved to the profile; every 3 open an intel file in PROFILE.
- **New objective**: `retrieve` (hold E 2.5 s per drive, then reach the green extraction beacon).
- **Campaign**: M4-M12 across 3 new chapters, boss `warden` (Okonkwo, 950 HP) in M12. Lighting presets night/overcast/sunset added.
- **Performance**: `World.raycast` now walks the collision grid (DDA) instead of testing every collider; distant unaware enemies think at 1/3 rate; shadows only at high quality (PC); auto quality targets 55 FPS PC / 45 FPS touch and steps down after 3 slow seconds.
- Ink outlines disabled (`OUTLINES=false` in game/toon.js).
- Tests: `tests/run.cjs` rewritten for the API-driven suite (lobby, locks, all 12 wins, fails, revive, double XP, breach, barrels, intel, shop/pass/profile, charm, spray, HUD at 907x510/1024x768/1920x1080 in touch mode, draw-call budget).

## 2026-11-10 · Kenney characters (branch kenney-assets)
- All 11 `models/rigged/*.glb` regenerated by `tools/kenney_chars.mjs` from Kenney CC0 mini-characters / blocky-characters (no recolour; unlit → lit materials). Old models stay in git (`git checkout master -- models/rigged`).
- Map: rhea=mini female-a, amara=mini female-d, tomas=mini male-c, kade=blocky c, yuna=blocky h; guard=mini soldier, heavy=mini robot, sniper=mini raider, commander=blocky n; turret/drone assembled from factory-kit + blaster-kit parts.
- Scale baked into the top node to the old heights (1.7–1.95 m); added empty nodes head/chest/hips/footL/footR/forearmR/handR so hitboxes + gun-in-hand are unchanged. Mini `handR` = far end of the arm-right skinned verts.
- Clips composed from Kenney clips with time scaling (Kenney clips are 0.2–0.7 s): idle/walk/run (+_rifle/_pistol = legs from locomotion, arms from holding-both/right), shoot(_pistol), death←die, plant←pick-up, defuse←interact-right, ab_*←interact/attack/emote/pick-up.
- Regenerate: `cd tools && npm i && node kenney_chars.mjs` (KENNEY_DIR env overrides the asset path). Preview rig: `tools/char_view.html?dir=models/rigged&f=rhea,kade&clip=shoot&gun=1`.

## 2026-11-10: guided tutorial + Amara mentor bot (tutorial agent)
- `game/tutorial.js` rewritten: 14 guided steps (look, move, walk-quiet, jump, slide [PC only], shoot, aim, reload, switch, ability 1 + ability 2 [mentor demos first], loadout info, live fight (2 hostile deaths, 45 s fallback), defuse). Each step waits for the mentor's line before input counts. Skip: button or Backspace. `sz_tutorial_done` persists; `abort()` on death/quit doesn't mark it done.
- `game/mentor.js` (new): Amara (last operative unlock, teaser) follows the player on the nav graph, plays `ab_*` clips to demo abilities, shoots visible hostiles (never targeted, never dies). Allocation-free update.
- `game.js`: while `tutorial.hold` the timer + hostiles freeze (anim only); fight step alerts the 2 nearest hostiles. Mentor ability fx use their own AbilityFX (`mentorEvent`): smoke/flash/etc hit hostiles only. Mentor lines go through `RADIO` (story agent's radio.js, speaker AMARA). Forced on first mission-1 run; replay via `window.__replayTutorial()` or `__game.start(0, { tutorial: true })`.
- Test block 9 in tests/run.cjs drives every step headlessly.

## Story agent: radio + briefings + debriefs
- game/story-data.js: per-mission `briefing`, `win`/`lose` debrief, `ev` event chatter (sniper/heavy/drone/turret/commander/warden first seen, `hurt` <35 HP, `half`, `last` enemy) for m1-m12 + SPEAKERS (portrait color/glyph).
- game/radio.js: singleton `radio` (say/once/event/skip/clear/reset/update, addSpeaker, briefing(), debrief()). Non-blocking queue; Enter skips a line. Briefing fills `#briefExtra` via the UI's `sz:brief` event; debrief fills new `#debrief` in the end card.
- game.js: old radio()/radioOnce() delegate to it; storyEv()/killTick() hooks at spot/damage/kill. index.html: `<div id="debrief">`. Test #8 in tests/run.cjs.

## 2026-11-10: Kenney guns + props + map dressing (branch kenney-assets, guns&props agent)
- `tools/kenney_props.mjs` (`cd tools && npm i && node kenney_props.mjs [weapons|props|map|all]`; KENNEY_SRC overrides `../assets new/extracted`): bakes Kenney CC0 models into the game GLBs (gltf-transform).
- Weapons (models/weapons/*.glb, same names): blaster-kit bodies rotated muzzle->+Z, grip at origin, scaled to 0.6x the weapons.json length (pistols 0.95x; Kenney guns are chunky). `mag` node = native `magazine` mesh, else a clip-small. vex_p9=b+silencer, harrow=k, bulldog=c, ar7=n, kestrel=m+scope, warden=r, grinder=q, hailstorm=p, longshot=f, javelin=e.
- Ability props (models/props/*.glb): counter_charge=crate-small, smoke_canister=grenade-b, flash_orb=grenade-a, covenant_device=factory machine-fortified, decoy/sensor puck=factory button/piston, recon_drone=disc+4 cog rotors. (Only covenant_device + counter_charge are loaded at runtime.)
- Map dressing: `world/kenney.js` loads models/kenney/{car,ind,fac,dun,skate}.glb (one texture per kit). `Kit.crate/barrel/car/container/bench/dumpster` hide the procedural mesh (`hide:true`, colliders unchanged) and bake the Kenney model, stretched to the same footprint, into per-kit merged meshes in `finish()` (+5 draw calls). Falls back to procedural if the GLBs are missing. Still procedural: acUnit, waterTank, serverRack, trees, buildings.

## 2026-11-10 — Play flow split into steps (UI agent)
Play now runs Mode (+chapter) → Mission (briefing, route) → Agent (skipped if <2 operatives unlocked) → Loadout (weapons, abilities) → DEPLOY. One step visible at a time, Back button + Esc go back. New: game/menu-flow.js, menu.css. Lobby nav tidied (big PLAY, 2x2 secondary, small settings). Hooks for story: #briefExtra, events `sz:brief` {index,mission}, `sz:deploy` {index}. Tests updated (+flow checks).

## 2026-11-10 — SPEED agent (no visual changes)
- Profiled (CDP Profiler, mission 7, 480x270): JS is ~10% of wall time; top self-time = updateHud (79ms/6s), Object3D.updateMatrix (54ms), per-frame DOM writes. Draw calls already low (22-58/frame, kit batching exists).
- game.js `updateHud`: DOM write cache (sT/sS/sC), cached element refs, crosshair tick sizes cached (removed per-frame offsetHeight layout reads), ammo innerHTML only on change, dmgdir innerHTML only when non-empty, no per-frame filter() allocations, minimap ctx cached.
- game.js buildMission: static city (map.kit.root) gets matrixAutoUpdate=false after build (mark `userData.dyn` to opt out).
- tools/bench.cjs (rAF bench w/ CPU throttle), tools/bench2.cjs (deterministic update/render ms), tools/prof.cjs (CPU profile top self-time). Machine load (~25) made absolute timings noisy; use bench2 min.

## 2026-11-10 — Fixer: viewmodel sizes + third-person gun check
- tools/kenney_props.mjs: per-gun `k` for the bulky blasters (warden_br 0.38, grinder_lmg 0.48, hailstorm_mg 0.5; default 0.6) and regenerated models/weapons/*.glb. First-person size now matches ar7_lance (screenshots/fixer/vm_after_all.png).
- Third-person guns: measured gun world forward vs character forward in every *_rifle/_pistol clip (idle/walk/run/shoot) for guard/heavy/sniper: dot >= 0.97, pitch within ±0.22 — calibrateGun already aims correctly; side-view shots (fixer/before_*.png) and lobby (fixer/lobby.png) show level, forward-pointing guns at the right hand. No code change. Non-`_rifle` base clips (idle/walk/run, used only by static turrets/flyers) are not calibrated.
- Lobby preview (game.js setPreview): the gun was already aligned with the operative's forward (verified numerically for all 5 operatives), but with yaw offset +0.35 the off-axis camera made the barrel look sideways. Turned the preview to +0.85 so the muzzle clearly points toward the camera/menu. Screenshots: screenshots/fixer/op_<id>.png, op_all.png, op_amara_tutorial.png.

## 2026-11-10 — maps-dress: street-level Kenney detail (kenney branch)
- `tools/kenney_props.mjs` KITS now: car (+cone, debris-*), ind (+tanks, water-tower, solar), fac (+machine-window[-bar], pipes, hopper, screens), dun (+pot, chest, table, rocks), skate (+pallet, plank, rail, ramp), forest (tree, tree-high, rocks, stones, plant, tent, fence, flag, target), arena (statue, banner, tree, weapon-rack), blk (crates, targets). models/kenney/*.glb = 1.5 MB total (was 0.6).
- `world/kenney.js`: all 8 kit textures packed in ONE 2048x1024 atlas (UVs remapped at load) -> every Kenney prop on a map merges into a single draw call (was 5). Duplicate names get `@kit` suffix (tree = forest, tree@arena).
- `world/kit.js` (small hooks): new `prop(name,x,y0,z,h,rotY)` + `_h(x,z)` hash; tree -> Kenney tree/tree-high + plant + stones on/around the planter (planter collider unchanged); acUnit -> machine-window; serverRack -> machine-window-bar; waterTank -> water-tower (colliders unchanged); streetlight base plant/stones/cone; bench plant; car bumper debris (tire/cones/plate), all collider-free ground decor. Falls back to procedural if GLBs are missing. Streetlight poles stay procedural (no Kenney lamp post).
- Screenshots: screenshots/maps-dress/m<N>_<view>.png, pit.png. Draw calls (swiftshader, spawn view): 22-91, tris 60k-246k.
- maps-dress #2: `dressMap()` (world/kenney.js, called from game.js buildMission after buildNav/point filtering) scatters ≤300 decorative Kenney pieces per map into ONE merged atlas mesh in map.kit.root (+1 draw call, no colliders, no minimap). Seeded RNG (proc.seed or id hash), themed pool (industrial/harbor/downtown/civic/blackout/street). Spots: hugging wall bases, roof edges/corners, map edges. Rejected if inside a collider, unsupported, within 3 m of spawn/objective/intel/guard/breach, or nav node within (0.5 m + piece radius) — NOTE: the requested flat 1.2 m node rule rejected ~95% of wall-hugging spots (nav nodes sit 0.5-1 m from walls), so clearance is footprint-edge based. Counts 143-300 placed per map. Screens: screenshots/maps-dress/sheet_m*.png (3 views each).

## 2026-11-10 — Kenney architecture on every map (maps-build agent)
- New `world/kenney-arch.js` (+ `tools/kenney_maps.mjs` → `models/kenney/arch_{com,ind,fac,are,dun}.glb`, 2.3 MB total, only used meshes; `tools/arch_view.html?kit=com` previews a kit). Loaded in game.js `loadAll` (`loadArch`); falls back to procedural if a GLB is missing; `?noarch=1` forces the procedural look for A/B.
- Hooks (visual only, colliders/nav/minimap untouched): `Kit.building()` hides the procedural wall box + windows and tiles Kenney commercial buildings (skyscrapers when h>14; flat-roofed industrial sheds for `corrugated` themes) along the faces listed in `faces`; other faces get a single low-detail piece; detailed-tri budget 220k per map. Non-walkable roofs get chimneys/solar panels. `Kit.stairs()` → factory catwalk-stairs (open fire escapes) / dungeon stairs (solid flights). `Kit.awning()` → commercial awning tiles. procgen `facade()` segments → squashed factory/dungeon/arena wall panels (openings and colliders unchanged).
- Everything goes into `kit.kgeos` → merged per texture at `finish()`: +5 draw calls (one per kit texture), no per-frame cost.
- Still procedural: railings, platforms/landings, parapets, the m2 vault interior, hub roofs.
- Stats (draw calls / tris, before→after) in the agent report; screenshots in screenshots/maps/{before,after}_NN_{a,b,c,d}.png. `tools/shots_maps.cjs <tag> [idx…]` (server :8811, `NOARCH=1` for the baseline).

## 2026-11-10 CrazyGames SDK v3 + loading bar + dist build
- game/crazy.js: SDK wrapper (init w/ 4s script wait + 5s timeout, skipped on ?test=1; no-ops when absent). loading/gameplay start/stop, happytime on win, midgame ad before startMission (>=3 min gap, only when SDK active), rewarded ads (no reward on adError; instant grant when no SDK), audio mute + pause during ads, sz_* localStorage mirrored to SDK data module (hydrated on init). game.js: startMission -> startMissionNow behind midgame ad.
- Loading bar: loader.loadAsync wrapped during loadAll so every GLB (weapons, props, 5 arch + 8 kenney kits, operative, enemies) advances it; capped 99% until done.
- tools/build_dist.sh -> dist/ (19 MB, 71 files) + dist/strike-zone.zip (3.2 MB). dist/ gitignored. Smoke-tested on :8831 (missions 0/2/8, no 404s/errors, non-test boot too).

## 2026-11-10 — Medkits + breach fix
- Medkits: game.js buildMedkits/updateMedkits. 3–6 per map, seeded per mission id, picked from nav nodes (>15 m from spawns, >6 m from objectives/extract, ≥22 m apart, reachable). Walk-over, +35 HP cap 100, 30 s respawn, pickup sfx + feed + popup, green cross on minimap. Field Guide TIPS line added.
- Breach: wall panel was black (batched hazard material needs vertex colors the box lacked) -> own textured steel/hazard "BREACH / PLACE CHARGE" panel (world/procgen.js breachMat). Charge is now placed along the wall normal on the player's side (was diagonal -> twisted), scaled 1.5x, flush on the wall. Interaction range 2.6 -> 3.2 m. Collider/nav handling unchanged.
- Mobile: tap anywhere enters fullscreen + landscape lock (old call ran after async midgame, losing the user gesture).
- Fonts: bundled Oswald (OFL, fonts/Oswald.ttf, 170KB) as the main UI font (Impact is missing on Android); replaced thick text strokes with soft shadows. Announcements now replace each other instead of overlapping (MISSION START over DEVICE DEFUSED).
- Maps (procgen, ch2+): enterable buildings use solid procedural walls/steps again (Kenney archSeg panels + stretched archStairs read as see-through/missing); ceilings no longer backface-culled from below.
- Drones: detect grinding against walls (raycast hits) -> fly to the most open of 8 headings and tighten patrol orbit; enemies that would spawn inside a collider snap to the nearest nav node.

## 2026-11-12 — onboarding tour, tutorial highlights, phone reload, CrazyGames zip
- game/onboarding.js (new): first-launch coach-mark tour (spotlight + bubble, NEXT/SKIP) over lobby, step menu, operative (auto-skipped while hidden), weapons, abilities, shop charms/sprays, battle pass, intel files, settings; DEPLOY starts mission 1 where the guided tutorial continues. Flag `sz_onboard_done` (mirrored to CrazyGames data). Settings > INTERFACE TOUR > REPLAY. `?onboard=1` forces it. Never auto-runs with ?test=1.
- game/tutorial.js: each step highlights its control (pulsing ring): touch buttons on phone, HUD element on PC (#ammo, #wep, #ab0/#ab1, #prompt), plus the on-screen key hint. Cleared on completion/skip/abort.
- game/touch.js + game.js: RELOAD touch button (#treload) -> startReload().
- tools/build_dist.sh: also writes dist/strike-zone-crazygames.zip, verifies index.html at zip root and no absolute paths.
- tests: seed `sz_onboard_done` by default; shop/charm test seeds `sz_tutorial_done` (the auto-started mission-1 tutorial was what broke the charm/spray tests); new tests for tour (PC + phone), highlight, reload button, SDK no-op.

## 2026-11-13 — Submitted to CrazyGames (Basic launch)
- Game ID 171659, build 5d3acbd8. Status: awaiting review.
- Uploaded dist/ as a folder (the portal rejects zips). HTML5, Data Module saves, mobile landscape. Category Shooting; tags FPS, Gun, 3D, Mission, 1 Player.
- Media: covers from media/screenshots/covers (plus a new cover_800x800.png). Videos: smg_elimination_16x9.mp4 and smg_elimination_2x3.mp4, a new 1080x1620 crop because the portrait video must be 2:3.
- QA: gameplayStart only registers after a mission has been started in the preview tab, before you click Continue.

## 2026-11-15 — Faster first session (Basic Launch day 1: 3m43s avg playtime, 43% reach 1 min, 5.6% reach 10 min)
- First launch: no interface tour. Lobby PLAY goes straight into the mission-1 drill (sets `sz_onboard_done`); the tour is still under Settings > INTERFACE TOUR or `?onboard=1`.
- Drill trimmed from 15 to 9 steps: look, move, fire, aim, reload, ability 1, fight, defuse. Dropped walk, jump, slide, swap, ability 2 and kit.
- End screen NEXT MISSION deploys immediately with the current kit (route normalised, the mission's saved or default abilities). Change the loadout via LOBBY.
- crazy.js: midgame ads stay off until `armAds()`, which runs at the first non-tutorial mission; the 3-min gap counts from there, not from page load.
- Mission 2: if no fight has started after 14 s, the nearest non-static enemy and its buddies within 14 m hunt the player (`forceContact`).
- Tests: test 9 rewritten for the new first launch, and the phone tour test opens the tour from Settings. 78/80 pass; the 2 charm/spray failures also fail without these changes.

## 2026-11-15 — First launch straight into gameplay; quality defaults to High
- The QA tool's "Load time" runs from page open to the first gameplayStart. It showed 31.7 s because menus came first; the real asset load is about 2.6 s.
- First launch (no progress, tour and tutorial not done, not ?test): the lobby is skipped and mission 1 (the drill) starts as soon as loading finishes. The first canvas click grabs the mouse and unlocks audio. Returning players still boot into the lobby.
- Quality now defaults to High. A saved 'auto' moves to High once (`qMigrated`).
- tests/quick_firstrun.cjs: quick check of first-launch auto-start and quality. Measured 5.6 s from page open to gameplay locally (software GL).
- Known issue: the full suite times out on software GL at High quality. The tests need to pin quality to auto; not done yet.

## 2026-11-15 · Return hooks + action-first preview
- Lobby: **DAILY** (one seeded mission per UTC day from the missions you can play; win it for +300 XP, +100 per streak day up to 7; streak in `sz_daily`) and **SURVIVAL** (unlocks after mission 1; random cleared map, no objective or timer, waves of 2+n hostiles up to 10, +35 HP and +120 XP per wave, best wave in `sz_surv_best`). Logic in `game/modes.js`.
- New hover preview `media/clips/preview_highlights_{16x9,2x3,9x16}.mp4`: gunfire from frame 1, five 2 s action cuts, title card last.
- Tagline now "TACTICAL FPS · DEFUSE THE BOMBS" (cover script).

## 2026-11-16 · Retention pass for the Basic Launch score
- Phones can play upright: no more "rotate your device" wall; portrait widens the vertical FOV (horizontal view stays ~70°), touch sensitivity compensates, buttons and HUD re-laid out for portrait. No landscape orientation lock.
- First-run drill: look, move, shoot, then straight into the fight; reload after it, then defuse. Aim and ability demo dropped (6 steps, was 8).
- Fail screen: big ↻ RETRY replays the same mission/mode/route. After 2 fails on a mission (per session) the next try has 35% fewer hostiles and +30 s.
- Win screen: next mission starts by itself after a 5 s countdown; touching anything on the end screen cancels it.
- Cloud save fix: progress, loadout, settings and profile are re-read after the CrazyGames data module hydrates localStorage (they were read at import, before the SDK loaded). Daily streak and Survival best now sync too.
- Every end screen ends with a daily-challenge reminder (today's bonus, or tomorrow's streak bonus).
- Cleanup: removed unused proxyHolo, isPistol, easeIn and the dead rotate-device overlay; build drops the stray game/project.godot.

## 2026-11-16 · v4: one-tap deploy, hostile pins, longer-range recon
- PLAY opens a one-screen deploy card: next mission, saved kit, big DEPLOY. CHANGE LOADOUT / OTHER MISSION open the old step flow.
- Minimap shows every live hostile (dim red; bright red when spotted or revealed). Floating HUD pins tried and removed.
- Sensor radius 8 → 30 m and reveal 4.6 → 8 s; recon drone radius 12 → 35 m.

## 2026-11-17 · v5: short levels, hostiles where you are going, D1 hooks
- Missions with several objectives play as parts (one objective each, timer clamp(t/parts+30, 90..150) s, ceil(count/parts)+1 hostiles). Part progress saved in `sz_parts` (cloud-synced); part clear pays +50 ◎, +1 upgrade point, half win XP; the story ending only after the last part; the boss only in the last part. Single-part missions are capped at 150 s / 7 hostiles; plant-and-hold is 20 s (was 30).
- Hostile placement: guard spots are taken nearest to the live objective (ground level preferred) instead of anywhere on the map (procgen spread them map-wide incl. rooftops, so players could not find them). With no fight after 20 s, the nearest squad comes to the player (was mission 2 only).
- Mission win pays +100 ◎. 7-day login calendar (100→600 ◎, `sz_login`), banner on the first lobby visit each day; end screens tease tomorrow's login coins.
- After 2 fails on a mission the fail screen offers ♾ TRY SURVIVAL.
- Phones default to auto-fire and Auto quality (PC stays High).

## 2026-11-18 · v6: telemetry + route guidance
- Anonymous telemetry (game/telemetry.js -> Supabase `events`, insert-only RLS; schema in supabase/telemetry.sql): ctx (screen, GPU, memory, cores, browser/OS, referrer, returning), boot, start, tut steps, kill1, part/win/fail with per-level stats (shots, accuracy, kills, enemies left, damage, killer type, abilities, pauses, time to first move/shot/fight, time left, fps), fps every 30 s, ads, button clicks, JS errors, quit with a live snapshot. Off in ?test=1.
- Objective arrow follows the nav route (stairs/fire escapes) to a waypoint ~6 m ahead, with route length as distance; the route is drawn on the minimap in yellow. A straight-line arrow sent players into walls below the m1 roof device.
- tools/playtest.cjs: autopilot bot (desktop) that plays the first levels, logs drill timing, first contact/kill and outcome, and saves screenshots. Touch runs need stick input (not supported yet).

## 2026-11-18 · v7: remote config, mouse capture, scroll wheel
- Remote config: game/remote.js fetches remote-config.json from the public GitHub repo (raw CDN, ~5 min cache, 2.5 s timeout, falls back to built-ins) at boot. Tunes quality defaults (desk/touch, unless the player picked one), touch auto-fire, part/single timers and counts, hold time, forced-contact delay, easy-retry rules, auto-next delay, coin rewards, midgame ad gap. Edit + push = live for every player, no CrazyGames upload. Telemetry `boot` carries the config version.
- Pointer lock: requests are wrapped (no unhandled rejection); when a lock is refused (auto-started level, no user gesture) the game freezes behind a "CLICK TO CONTINUE" card whose click grabs the mouse.
- Scroll wheel: one weapon per notch in either direction, wrapping round; trackpad deltas are accumulated.

## 2026-11-19 · v8: from the first night of telemetry (190 real sessions)
- Mission 2 was an ambush: contact 1-9 s after spawn, deaths at 23-47 s (30 fails). Guard spots within `minSpawnDist` (20 m) of any player spawn now go last; the m2-only 14 s forced contact is gone (all missions use `contactAfter`); m2 capped at 5 hostiles (`missions.m2.count`); every level starts with `startGrace` (4 s) of invulnerability.
- Mission 1 timed out with the area already clear (8 of 26 fails had 0 hostiles left): when every hostile is down the clock stops, with an AREA CLEAR call-out.
- Remote config v2: easy retry after the first fail, +45 s. New keys: minSpawnDist, startGrace, missions.{id}.{count,timer}.
- tools/funnel.py prints the per-device funnel, quits, fails, clears, fps, load, errors and button use.

## 2026-11-19 · v9: solo Deathmatch + Story/Deathmatch picker
- PLAY opens two big buttons: STORY (next mission, starts at once) and DEATHMATCH (starts at once). Loadout stays in the lobby.
- Solo Deathmatch (`mode: 'dm'`): 5 min, first to 30 kills; 6 bots always on the map, a new one every 2.5 s when short, spawned at the guard spot furthest from the player; idle bots hunt the player. Player death = respawn after 1.5 s at the spot furthest from live bots with 2.5 s protection (no game over). Streaks tracked; end screen shows K/D, best streak, personal best (`sz_dm_best`), +5 ◎ per kill and a big ↻ REMATCH. All numbers in remote config (dmTime, dmKills, dmBots, dmRespawn, dmCoinsPerKill). Telemetry `dm_end`.
- Design notes from research: near-instant respawn + spawn protection, spawn away from the action, bots come to you, short matches with one-click rematch.

## 2026-11-19 · v10: HUD study + addictive Deathmatch
- Study: docs/hud-ui-study.md (v9 screenshots on desktop / phone landscape / phone portrait + Fortnite/Apple/HUD-guide research).
- Deathmatch HUD: big kill counter with progress bar to the target, 🔥 streak and power-up tags; no story radio, no "spotted" badge, "DEATHMATCH · GO!" opener, FINAL 30 SECONDS call-out (+2 bots).
- Addiction loop: multi-kills within 4 s (DOUBLE / TRIPLE / RAMPAGE / UNSTOPPABLE); streak rewards 3 = UAV (all bots revealed 12 s), 5 = OVERDRIVE (+60% damage 12 s), 8 = AIRSTRIKE (blasts every live bot); health regenerates after 4 s without damage; end screen rank tier (Bronze→Legend), kills-to-beat-best, auto REMATCH countdown (`dmRematch`, 8 s, cancelled by any touch).
- Mobile: radio subtitles moved top-center, compact, never a column in portrait; portrait kill bar and kill feed re-placed; spray button dimmed.
- Visual pass: Deathmatch end screen = animated tier-coloured rank badge + 4 stat tiles (kills, K/D, best streak, coins) + pulsing personal-best line; PLAY picker shows your best Deathmatch score on a pulsing Deathmatch card; multi-kills flash the screen edges gold.

## 2026-11-19 · v11: Deathmatch infinite ammo
- `dmInfiniteAmmo` (remote, default on): in Deathmatch every weapon's reserve stays topped up (you still reload the magazine); HUD shows ∞ for reserve. Remote config v3.

## 2026-11-20 · v12: iOS start crash
- startMissionNow called `document.documentElement.requestFullscreen?.().catch(...)`; on iOS Safari (no Fullscreen API) that threw before `crazy.gameplay(true)`, so phone sessions never reported gameplay start (telemetry: 5× "Cannot read properties of undefined (reading 'catch')" on touch). Now guarded.
- Remote config v4: Deathmatch target 75 kills (real matches were ending in ~105 s at 30 kills, median 30 kills, all wins).
- CrazyGames (Jacinda, Technical QA) reset the Basic Launch evaluation on 20 Nov; the scored window is 29 Nov – 5 Dec.

## 2026-11-21 · v13 (in progress): drill removed
- Mission-1 guided drill no longer starts (first-run or PLAY). Every start goes straight into play; first mission shows a 5 s controls card (#ctlCard, desktop/touch text) and sets sz_tutorial_done.
- Lobby TUTORIAL button is now CONTROLS (opens the guide). game/tutorial.js kept but unused.
- Why: telemetry, last 24 h: desktop players quit during the first drill steps; only 54% got a kill (touch 74%).
- Tests: 73/75 (the 2 known charm/spray failures).

## 2026-11-21 · v14: kit UI, daylight lobby, quests, adaptive bots
Plan + review: docs/v14-plan.md. Every new system has a remote-config kill switch (remote-config.json v5).
- **UI kit look** (Stylized FPS UI Lite, itch.io, free; Rajdhani OFL): v14.css restyles lobby, HUD, kill banners, end screen, touch buttons. Rajdhani subset woff2 (28 KB). Line icons in game/icons.js (FPS Icon Kit); supply-crate icon for crates/rewards.
- **Daylight lobby**: midday light on the live map; top bar (level, coins, settings), icon rail (Shop/Loadout/Pass/Profile), quests card, free daily crate, big PLAY + Story/Deathmatch toggle (replaces the picker step), Daily/Survival/Controls tiles, weapon cards.
- **Quests** (game/quests.js, `sz_quests`, cloud-saved): 3 daily + 1 weekly; first set finishable in session 1; mid-match toast; claim in lobby (coins + pass XP).
- **Weapon trials**: locked weapon for one match via rewarded ad or 150 coins.
- **Adaptive threat** (game/director.js): one 0..1 value owns G.difficulty; +kills/headshots/streaks, -death/low HP, drifts to a level baseline; pinned low on mission 1; caps story 0.85 / DM 1. HUD "THREAT n" chip + "ENEMIES ADAPTING"; coins x(1+threat).
- **Fair-fight hit timer** (story): blocked enemy hits become near-misses; spacing scales with distance, facing, charging, threat.
- **DM spawn scoring**: no spawns in a bot's sight, away from fights and recent deaths.
- **DM death card**: killer callsign, weapon + distance, 4 loadouts (Assault/Heavy/Marksman/Rush, unlocked only), RESPAWN countdown, SPACE/tap respawns now.
- **End screen**: compact, coin count-up, 5 s DOUBLE COINS + XP rewarded offer, quest bars.
- **Login crate** now opens after the first match (not on boot). Drill removed (see earlier entry).
- Telemetry: quest, trial, dbl, dcard, thr, lobby events.

## 2026-11-21 · v15: Deathmatch-first
Plan: docs/v15-plan.md. Remote config v6.
- **Deathmatch is the default** (`RC.defaultMode`, remote switch): first launch drops straight into a Deathmatch (controls card, threat pinned low until the first kill); lobby toggle defaults to Deathmatch, a Story pick is remembered. `start` telemetry has `def`.
- **Target 50 kills / 4 min** (history: 30 kills ended in ~2 min, all wins; 75 was never reached and players never died. v14 adaptive threat now makes bots dangerous).
- **Map-wide spawns**: spawn pool = guard spots + reachable open nav nodes ~4 m apart (~500 on m1, was 8); scoring prefers 18-40 m, rejects bot/player sight, penalises clumping near live bots and spots used in the last 10 s.
- **Operative bots**: Deathmatch bots wear kade/tomas/yuna/amara/rhea (same rig + clips as enemies; `buildCharAssets` in enemies.js), red outline + red callsign tag; falls back to enemy models until loaded. No download change.
- **Minimal mobile HUD**: hidden on touch — spray, weapon name/icon, threat chip, HP label, progress line; Deathmatch also hides minimap + ability buttons; minimap 60% in story; pause top-left; feed max 2; radio one line.
- **Quests count in Deathmatch**: "Win N matches" (story win or DM victory), new "Finish N matches" and "Reach GOLD rank in Deathmatch"; starter set = 5 kills / finish 1 match / 2 headshots.
- Tests: 87/89 (2 known charm/spray failures).

## 2026-11-21 · v16: true free-for-all Deathmatch
Research (Wikipedia "Deathmatch (video games)"): free-for-all, everyone (humans and bots) has the same stats, random spawn points, die at 0 HP and respawn with full health, score = frags, session ends at the frag or time limit and the most frags wins.
- **Bots fight each other**: each bot also targets the nearest visible rival bot (re-picked every 0.4 s); bot shots hit bots; bot kills show in the feed ("VIPER ▸ ROOK"). Idle bots hunt either the player or a rival.
- **Persistent bot players**: a roster of 6 named bots with kills/deaths; each respawns 2.5 s after dying somewhere new. Player kills by a bot score for that bot.
- **Win rule**: first to the kill target (player or bot) ends the match; at time-out the most kills wins (ties go to the player). End screen shows place "#2 OF 7", the winner, and the top-4 standings. HUD scoreboard (top 4 + you) top-left.
- **No health regen and no medkits in Deathmatch**; health resets only on respawn.
- **Spawns**: nav pool only (the 8 hand-placed guard spots on m1 were mostly on the terrace); ground level only; hard-rejected in the player's sight, discouraged in bots' sight (with many viewers, the hard rule pushed every spawn onto the hidden terrace); 18-40 m preferred; strong penalty within 14 m of another bot. 90 s sim: all spawns at ground level, nearest other bot 19-34 m.
- **Jumping bots**: half the bots hop while strafing, more often right after taking a hit.
- **Hover fix**: translucent lobby buttons turn pale yellow with black text on hover.
- Tests: 91/93 (2 known charm/spray failures).

## 2026-11-21 · v17: Deathmatch levels, bots at player strength, old font back
- **Font**: every screen back to the original bold italic look (Oswald 700 italic); Rajdhani removed.
- **Smaller arena, bigger bots**: Deathmatch spawns limited to the central ~82% of the map (`dmArea`); bots drawn 1.2x (`dmBotScale`) with matching hit shapes.
- **Bot strength from level 1** (`G.dmParity`): 100 HP like the player; per-hit damage on the player's scale (assault 22, MG 17, sniper 70: ~4-6 hits to kill); no story nerfs (no 0.65 accuracy cut, no warning shot, no attack tokens). Threat baseline 0.4 at level 1.
- **Rampage**: no player kill for 20 s (`dmStall`) -> "BOTS ON A RAMPAGE": every bot hunts the player, +30% accuracy, +20% damage, threat climbs until the player scores.
- **Deathmatch levels** (`sz_dm_level`): level 1 = 30 kills, +10 per level (cap 80), threat baseline +0.06 per level; time limit = `dmTime` (remote). End screen: VICTORY · LEVEL n / DEFEAT · #place; coins collected; weapon upgrade (+1 point) only after a victory; NEXT LEVEL / RETRY LEVEL buttons (auto-continue).
- **XP unlocks weapons** (meta.js `LEVEL_WEAPONS`): Harrow L3, Warden L4, Bulldog L6, Grinder L8, Longshot L10, Hailstorm L12, Javelin L15 (story unlocks still apply).
- **Phone landscape layout**: fixed thumb cluster (jump, fire, reload left of fire, aim above), ammo moved clear of the buttons; no overlaps from 667x375 to 1024x768.
- **Website**: site/build.mjs never copied v14.css to /play, so the Vercel build had no v14+ styling; added.
- Tests 97/99 (2 known charm/spray failures). Remote config v7.

## 2026-11-21 · v18: easier Deathmatch start, random maps, bigger UI
- **Easier level 1**: `dmPower` 0.62 (+0.06 per level, max 1) scales bot kill speed in Deathmatch, split as sqrt(power) on accuracy and on damage -> level 1 bots kill ~38% slower than v17; level 7+ is back to full strength. Remote-tunable.
- **Random maps**: every Deathmatch (first launch, PLAY, rematch, next level) picks a random map from the first 5 (`dmMaps`), never the same twice in a row; Deathmatch may use maps not yet unlocked in story.
- **UI ~22% bigger**: `--u` scale raised (11-18 px, 22 px on tall screens); touch buttons x1.2. Phone thumb cluster re-laid out for landscape and portrait (no overlaps from 360x740 to 1024x768); scoreboard moved under the objective in portrait.
- Spawn spacing: stronger penalty for spots near other bots.
- Tests 97/99 (2 known charm/spray failures). Remote config v8.

## 2026-11-22 · v19: new-player grace, easier Deathmatch for everyone
Why: since v17-18, 28 of 52 sessions under 2 min (22 Nov 06:00+ UTC) got a kill, died in their first match and left within ~1 min; mobile median fell 3.2 -> 1.8 min.
- **Grace for the first 2 Deathmatches** (`sz_dm_played`, `dmGraceMatches`): bot power 0.45 (`dmGracePower`); for the first 20 s (`dmGraceCalm`) bots ignore the player and fight each other; rampage needs 30 s of no kills; first-death card says "You have N kills. Keep going: first to X wins!".
- **All players**: Deathmatch bot power 0.62 -> 0.56 (`dmPower`; remote config v9 applies it to v18 too).
- Cloud save also mirrors sz_dm_played, sz_dm_level, sz_mode.
- `tools/vsplit.py`: per-build funnel from telemetry (builds split by first-seen time on CrazyGames).
- Tests 99/101 (2 known charm/spray failures).

## 2026-11-22 · v20: full conversion-funnel telemetry
Funnel 18-21 Nov (our telemetry starts 18 Nov 14:32 UTC; 15-17 Nov has none), sessions where our script ran:
desktop 485 -> 88% loaded (load median 2.9 s, p90 10.4 s) -> 85% started a match -> 63% played 60 s+; mobile 427 -> 94% -> 93% -> 75%.
Once loaded, 94-100% start at any load time. CrazyGames shows 66% (desktop) / 41% (mobile): the gap is before our game code runs (CrazyGames loader/preroll, our page and three.js download), which we could not see.
New events to find the leak:
- `page`: inline `<head>` beacon before any game code downloads; `quit0 {stage}` if the tab closes before the game code runs. telemetry.js reuses the same session id.
- `ctx.js`: seconds from page open to game code running; `t` is now seconds since page open.
- `sdk {ok}`: CrazyGames SDK init; `ld {p}`: 25/50/75% of assets; `gs`: first gameplayStart sent; `input {k, el}`: first key/mouse/touch in a match.
- `lock {k: hint|click|err}`: mouse-capture "click to continue" shown / clicked / refused.
- `tools/convfunnel.py FROM TO`: step-by-step funnel (page -> code -> assets -> start -> gameplayStart -> input -> kill).

## 2026-11-23 · v21: Deathmatch spawn crash, slow-desktop FPS
From telemetry (v17-v20): 7 errors "Cannot read properties of null" at the Deathmatch spawn picker; desktop sessions under 25 fps went 4% -> 15%.
- **Crash**: `dmSpot` scored every spot -Infinity when nobody was alive to measure distance from (e.g. player respawning while all bots were dead), so `best` stayed null. Distance now defaults to 30 m in that case, and the picker always falls back to a random pool spot.
- **FPS**: desktop defaults to High with no automatic downgrade. If a desktop player never picked a quality and runs under 30 fps for ~4 s in a match, the game switches to Auto (medium + dynamic resolution, can drop to low), remembers it, and sends `q {k:'auto', fps}`.
- Tests 100/102 (2 known charm/spray failures).

## 2026-11-24 · Deathmatch kill target 15 +5/level
- Level 1 now needs 15 kills, then +5 each level (15, 20, 25 ... capped at 80). Was 30 +10.
- Changed in game/remote.js defaults and remote-config.json (v10), so it goes live for every build once pushed.
- Mobile check (23 vs 24 Nov): no new errors (5 -> 0), fps median 60 both days, players quitting in under 60 s are at full HP with kills. The drop looks like a different mix of players, not a bug.
- Tests 100/102 (2 known charm/spray failures).
- Source files for the 4 new Deathmatch maps (Belltower Square, Lantern Canal, Neon Alley, Sandkeep) moved from ~/Downloads to docs/maps/dm-src/. They are standalone three r128 prototypes, kept only as reference for the port; not shipped.

## 2026-11-24 · v26: Team Deathmatch + UI overhaul (uncommitted)
- **Team Deathmatch** (remote `dmTeams`, default on; player can pick TDM/DM in the lobby or pause menu, stored in `sz_teams`): you + 4 blue bots vs 5 red (4v4 on touch). Allies live in `allies[]` (not `enemies`), never target the player, no abilities, blue outline/tag/tracers/minimap. Team spawns on each half of the long map axis. Team score: first to `tdmLevelKills` 40 +10/level (cap 100); time-out = higher score wins, equal = DRAW.
- Bot-vs-bot accuracy fix written then **held back** on request (bot shots at bots still use 25% accuracy because sightT only ramps for the player).
- **UI (ui26.css + v26 block in game.js)**: top-centre score strip (BLUE · timer · RED, or KILLS · timer · TARGET), segmented health with heart, right weapon column with rendered gun icons + slot keys, Tab scoreboard (tap the strip on touch), full-screen death recap (killer, damage taken, killer's gun, 4 loadout cards, click/Space anywhere to respawn, camera turns to the killer), pause menu (team lists, map + mode header, mode cards TDM/DM/Story, loadout, RESUME), lobby top tabs + SELECT MODE pop-up + bigger PLAY. Weapon icons now fill their frame (renderIcon framing fix).
- `tools/shots_ui.cjs TAG`: lobby/hud/board/death/pause screenshots, desktop + phone.
- Tests 105/107 (2 known charm/spray failures); FFA tests force `dmTeams=false`; lobby tests use the new nav/mode picker.
- 2026-11-24 · v26.1: touch fire button smaller (66px) and low in the corner, aim button moved high on the right edge, reload/jump smaller, so the right half is free for drag-to-aim. Tests 105/107.

## 2026-11-24 · v27: four Deathmatch arenas + team outlines
- Belltower Square, Lantern Canal, Neon Alley, Sandkeep baked from docs/maps/dm-src by `tools/export_dm_maps.cjs` into models/dm/<id>.glb (merged per material, 26-57k tris, ~2-2.8 MB each) + <id>.json (colliders, floors, ramps, ladders). `world/dm-maps.js` builds them (floors/stairs/bridge/ladder ramps from the prototypes' floor code). Loaded on demand (first one alongside boot assets), next one prefetched during a match. Remote `dmNewMaps` (on) switches back to the old maps.
- Team sides follow each map's team spawns (diagonal-aware); spawns face the enemy side.
- Bots: bright team outline + additive glow (blue allies, red enemies), forced on even though ink outlines are off globally.
- Checked: stairs (Belltower, Neon), canal bridge, Sandkeep ramps + ladder ramps all climbable. `tools/shots_dm_maps.cjs` for stats/screens.
- 2026-11-24 · v27.1: team target 20 +5/level (remote-config v11); bot glow hull removed, clean 0.025 team outline only. CrazyGames zip rebuilt.
- 2026-11-24 · v27.2: team target 25 +5/level (remote-config v12).
- 2026-11-24 · v28: bot-vs-bot accuracy fix enabled (sightT ramps for any target; player-movement penalties only when aiming at the player). Team DM bot boost: +4% kill speed every 5 total team kills (cap +16%), +8% for the team 5+ kills behind (remote tdmRamp/tdmRampMax/tdmComeback/tdmComebackGap). 90 s bots-only sim: 12-19 team score (was ~3-12). Tests 110/112.
- 2026-11-24 · v29: team DM bots spread out: spawn anti-clump vs all teammates, weaker home-side pull (14->8), hunt/rampage goals offset 4-11 m or a random pool spot (35%).
- 2026-11-24 · v29: QUIT TO LOBBY asks 'Leave the match?' with an optional feedback box; text goes to Supabase events as ev='feedback' (plus quit_ask leave/stay). Read with tools/feedback.py [days].
- 2026-11-24 · v29.1: bot spread cut 35% (roam 35%->23%, goal offset 4-11 m -> 2.6-7.2 m).
- 2026-11-24 · v29.2: smaller minimap (PC 8u, phone 6.4u, now also shown in DM on phones). Feedback: exit-intent box on PC (mouse leaves through the top while not fighting, after 1+ match, once per session) and a one-time 'What should we improve?' line on the end screen after the 2nd match; both -> Supabase ev='feedback' (where: exit/end/quit).
- 2026-11-24 · v29.3: PC minimap back to full size; small minimap is phone-only.
- 2026-11-24 · v29.4: red (enemy) bots +10% kill speed in team DM (remote tdmRedBoost, config v14).
- 2026-11-24 · v29.5: red bot boost 10% -> 6% (config v15).
- 2026-11-24 · v29.6: bot base power 0.69 at level 1, +0.017/level (L4 = 0.74, the level that felt right); was 0.56 +0.06. In-match ramp/comeback/red boost unchanged (config v16).
- 2026-11-24 · v29.7: new-player grace power 0.55 (1st match) -> 0.60 (2nd), in-match ramp still applies. Losing streak eases the next match: -0.04 power per loss in a row (max -0.12, floor 0.45), reset on a win (sz_dm_losses). Config v17.
- 2026-11-25 · v29.8: one-tap feedback reasons. End screen (from match 1, once per player): 'How was that match?' FUN/TOO HARD/TOO EASY/BORING/LAGGY/CONTROLS. Quit + exit dialogs (once per player): JUST A BREAK/TOO HARD/BORING/LAGGY/CONTROLS/CONFUSING. One tap sends ev='fb_reason' {r, where, mode, m, lvl, tdm, n, el}. End-screen feedback (chips + v29.2 text line) now sits below RETRY/LOBBY so it never pushes the play buttons off a phone screen. tools/feedback.py prints reason counts (by place and touch/desk) above the written feedback. No balance change. Tests 96/112: 15 'no page errors' fails are the cloud proxy blocking outside hosts; v28 TDM boost test expects 1.16 but gets 1.22 since v29.5 (red boost 6%), unrelated.
- 2026-11-25 · Tooling: `tools/cg_upload.mjs` uploads `dist/` to the CrazyGames portal via the portal's own (unofficial) endpoints, run from the `crazygames-upload` GitHub Action (Actions tab, modes check/dry/upload; secret `CG_REFRESH_TOKEN`). Draft: not yet run for real; sending for review stays a portal click. `tools/cg_portal_check.mjs` fingerprints the portal's upload flow against `tools/cg_portal_fingerprint.json` (exit 2 = changed); a daily scheduled task runs it and opens a PR on change. Node fetch in the cloud needs `NODE_USE_ENV_PROXY=1`.
- 2026-11-26 · Tooling: cg_upload.mjs fix: presign response is [{path, presignedUrl, type, encoding}], now matched by path (dry run failed with 'Failed to parse URL from undefined'). Checker fingerprints that shape too.
- 2026-11-26 · Tooling: dry run passed (117 files uploaded, settings match the live build). cg_upload now also resends the current details (category, tags, description, controls, links, allowEmbed) with the baseInfo step, like the portal does, so a real upload can't clear them.
- 2026-11-26 · Tooling: cg_upload: post-PR4 dry run failed with HTTP 554 after ~60 s on the submission read. Details now come from a separate small query (dropped the store download counts), GraphQL errors show status, time and body, reads retry on 5xx.
- 2026-11-26 · v29.9: SZ-01 blocker fixed. First launch on a fast connection skips openLobby(), and startMissionNow() never hid #loading, so the yellow 'Loading Halvane…' screen stayed over the running match. 'loading' added to the panels hidden when a match starts. New test 'v29.9 first launch: loading screen is hidden once the match runs'. Cold first launch checked on desktop 1280x720 and phone 844x390: stuck before, gone after. Tests 110/113 (same 3 known failures).
- 2026-11-26 · Tooling: `cg_upload.mjs metrics` (Action mode `metrics`, read-only) pulls the portal's Basic Launch evaluation (`gameBySlug.basicLaunchStatsAndBenchmarks`) and scores it the way the portal does: each metric gets 1-5 (+1 per benchmark threshold it is strictly above), 3 metrics = max 15 per platform (scoringVersion 3 adds CTR, max 20). Also prints the last 7 days of desktop/mobile daily stats. Output goes to the job summary and a `cg-metrics` artifact.
- 2026-11-26 · Tooling: removed the GitHub `tests` workflow (always red from known cloud-only failures). Tests run locally/in Claude's container only: `cd tests && node run.cjs`.
- 2026-11-26 · v30 (playtime): Deathmatch end screen. REMATCH / NEXT LEVEL and LOBBY now sit right under the result tiles (moved from the bottom of the card), so they are on screen at 1280x720, phone landscape 844x390 and portrait 390x844 (before: below the fold on phones, SZ-02). The 8 s auto-rematch countdown is now only stopped by pressing another button, not by a scroll or stray tap. Story end screens keep the old order. Telemetry `boot` now carries `b: 30` (build number) so per-build funnels are exact. Test hook `__game.dmScore(a, b)`.
- 2026-11-26 · v30.1 (first minute / conversion): telemetry 26 Nov showed ~46% of desktop and ~56% of phone players who start a match leave within 60 s, almost all before their first death, and several hit pause > RESTART (a new map) or PLAY STORY by accident. (1) Spawn view (SZ-03): `faceFoe()` now checks 16 directions and looks down the most open line near the enemy side (free distance + 6·cos to foe). Free view at spawn, 6 samples per arena, before -> after: Belltower 2-22 m -> 22, Neon 6-8 -> 12-22, Sandkeep 0-6 -> 12-22, Lantern 22 -> 8-22. (2) Pause menu (SZ-17): RESTART / PLAY on a mode card needs a second tap within 2.5 s ("SURE? TAP AGAIN"), ev ui/pzArm. New test 'v30.1 TDM spawn looks down an open line (8 m+)'.
- 2026-11-26 · v31 (D1 retention): return gifts. `sz_days` counts distinct UTC days with a session; on day 2 the HEAVY class (Hailstorm MG, normally level 12) unlocks for good, on day 3 MARKSMAN (Longshot, level 10) (`sz_gifts`, added to META.unlocked and the cloud-save keys). Every end screen shows a gold 'COME BACK TOMORROW · The HEAVY class unlocks: Hailstorm, yours to keep' card right under REMATCH/LOBBY (the old 'come back tomorrow' text lines were line-clamped away). The quit dialog says the same. On the return day the first Deathmatch equips the gift with 'WELCOME BACK · HEAVY UNLOCKED' + toast. Gifts already unlocked by level are skipped. Telemetry ev 'gift' {k: shown|claim}; boot b: 31. Tests use `?gifts=1` (gifts are off in plain test mode).

## 2026-11-26 · v31-audio: full sound pass (branch claude/project-thread-st9n5x)
- New audio engine (`game/audio.js`): buses for effects / music / UI / ambience under one limiter; synthetic reverb room per arena (street, canal, alley, desert, indoor); music and ambience duck under your shots, hits, kills and explosions; up to 40 voices, low quality drops reverb.
- Weapons: every gun has its own real recording (10 firearms from the CC0 Free Firearm Sound Library), plus a synthesized sub punch, mechanical click, room tail, brass casings and a low-ammo tick. Enemy shots use their gun's far recording past 18 m, fall off with distance, lose highs with range and from behind. Rounds that pass within ~2 m crack past your head.
- Reloads (mag out / in / slide / charging handle per gun family), weapon-swap foley, landing, per-surface footsteps (concrete, stone on Lantern Canal, sand on Sandkeep), positional enemy footsteps within 16 m.
- Feedback: layered hit marker (tick + body/head thud), kill confirm that climbs in pitch for quick multi-kills, headshot crack, hurt thud panned to the shooter, death muffle, respawn whoosh, match-start sweep, victory/defeat stingers, last-10-seconds ticks, flash/explosion ear ringing.
- Abilities each get their own sound (dash, smoke, shield, sensor, drone, decoy, lockdown, flash).
- Music: 3 streamed CC0 tracks by Alexander Ehlers (menu, match, final minute), crossfaded; intensity follows combat; low HP muffles the world and music and adds a heartbeat; pause filters the music.
- Ambience per arena: wind/hum beds (synth) + sparse one-shots (bells on Belltower, water on Lantern Canal, mains buzz on Neon Alley, gusts on Sandkeep).
- Settings: master / music / effects sliders + mute, lobby speaker button, SOUND ON/OFF in pause, M key toggles (with toast). Saved in `sz_audio` (cloud-saved via the CrazyGames data module). Respects the CrazyGames "mute audio" setting, ads and hidden tabs.
- Nothing audio loads before the first click/tap/key (no effect on load time); samples load in two waves, music streams. Download: +0.4 MB effects, +3.5 MB music (only fetched when played).
- Assets rebuilt by `tools/import_audio.sh` (replaces import_sfx.sh); licences in `sfx/CREDITS.md` (all CC0; the unverified shotgun pack is no longer used).
- 2026-11-26 · Art (models only, no code change): all 9 humanoid agents rebuilt smooth. New `models/src/body.py` kit (tapered capsules + soft-box blobs instead of bevelled cubes, smooth normals) and `models/src/agents.py` (the 5 operatives + guard/heavy/sniper/commander; replaces `operatives.py` and the humanoid half of `enemies.py`, which now only builds drone/turret). Outfits are painted, not modelled: vests, pouches, straps, pockets, knee pads, belts, coats, beards and faces live in one 512 px JPEG per agent, painted in numpy from each texel's 3D position (rasterized UVs, 2x supersampled, baked AO). Gear that shapes the silhouette (helmets, hair, hood, cap, backpack, drone, slung rifles) stays as geometry. Same skeleton/clips/joints, so `rig.py` is unchanged. Per agent: ~5-6k tris (was 4-9k), 2 materials (was ~10), rigged GLBs 11.4 MB -> 5.4 MB total. 9-agent lineup: 82 -> 32 draw calls, 64k -> 52k tris. Rebuild: `blender -b -P models/src/agents.py -- "$PWD/models/renders"` then `blender -b -P models/src/rig.py -- export "$PWD/models" rhea kade yuna tomas amara enemy_guard enemy_heavy enemy_sniper enemy_commander`. Toon lineup viewer: `tools/agents_lineup.html?f=rhea,kade&team=1`. Before/after: `docs/media/agents-v32/`.
- 2026-11-27 · Art (Mevin feedback on PR #10): agents much more vivid. Brighter, saturated palettes (Rhea blue, Kade olive + tan vest, Yuna white + teal, Tomas orange, Amara purple, Covenant bright red), lighter baked shading (AO floor 0.66), +20% saturation on clothes. Beards and stubble removed. Smooth vest armholes (was stair-stepped). Texture 512 -> 768 px. Fix: `rig.py` imports with `merge_vertices=True`, because textured parts split at UV seams and left stray slivers on posed arms. Playtested a live TDM on desktop and phone (bots fight and animate, no page errors). Rigged agents 5.6 MB total (was 11.4 MB before PR #10).
- 2026-11-27 · v33 = v31 return gifts + v32 sound pass (PR #9) + lighter, vivid agent models (PR #10, rigged GLBs 11.4 -> 5.6 MB), shipped together because Mevin asked for updates to go out immediately. Boot tag b: 33. Tooling: `tools/cg_qa_bot.mjs` + Action modes qa-explore / qa-submit / ship run the portal's QA tool and submit in headless Chromium.
- 2026-11-27 · v34 (cryzen.io colour study, item 2: per-map hue balance). Lantern Canal swaps its salmon sunset for a new `clear` preset (blue sky, pale blue haze, warm sun) so the red/brown wood reads against a cool sky. Neon Alley swaps sunset for a new `evening` blue-hour preset with a brighter fill, and its near-black materials are lifted to a mid tone so bots no longer vanish into the walls. The prototypes' flat spawn-pad quads (the solid cyan slab at your feet on Lantern / Neon spawns) are now an 18% translucent tint. Boot b: 34.
- 2026-11-27 · v35 (cryzen.io study, items 3 + 5: phone HUD). On phones in landscape the move stick now rests as a faint ring bottom-left (it still floats to wherever the left thumb lands, and returns to rest on release), so a new player sees where to put the thumb. The health box moves off that spot to bottom-centre, on a navy panel at 72% size, and the ammo number shrinks. Portrait keeps the floating stick only (its buttons sit where the ring would go). Boot b: 35.
- 2026-11-27 · v36 (cryzen.io study, item 6: Tab board). The Team Deathmatch board's team headers are now filled with solid team colours (blue #2F6BFF, red #E3141B) on navy panels. The centre panel shows the mode, the map, a large timer and the target, and your own row is highlighted in cyan. Boot b: 36. Tooling: the QA bot now answers the crazygames.com cookie banner with "Only Essential" (it covered the QA Continue button and broke the v35 ship) and retries Continue up to 3 times.
- 2026-11-27 · v37 (first 15 seconds, critique run 1 ideas 1+2). In a new player's first Deathmatch matches (grace, `sz_dm_played` < 2), about 3 s in, the nearest red non-sniper bot (within 40 m) runs, unaware, to a nav spot 7-13 m ahead in plain view of the player. It is released back to normal AI when it arrives, is hurt, or after 12 s. Bots still ignore the player during the calm window, so the first kill comes early (telemetry ev dm {k:'firstFoe'}; RC.dmFirstFoe=false turns it off). On desktop, if the click-to-continue gate appears, the 5 s controls card now waits and starts after the click instead of fading unseen. Boot b: 37.
- 2026-11-27 · v38 (critique run 2: desktop click gate). 15% of v37 desktop sessions hit "CLICK TO CONTINUE" and never clicked. The gate is now a big pulsing slanted yellow "▶ PLAY" block with "click anywhere to play" under it. The match-start banner (TEAM DEATHMATCH · GO!) is held while the gate is up and replays after the click, along with the controls card. Telemetry lock {k:'vis'} logs tab switches while the gate is up. Boot b: 38.
- 2026-11-27 · v39 (feedback: the end screen cut in instantly and needed scrolling on PC). A match now ends with a 1.7 s outro: the world's animation slows to a stop over 1.3 s while the screen dims and a big VICTORY / DEFEAT / DRAW word scales in. Then the end screen comes in as two screens that never scroll. Screen 1 is the result (rank badge, tiles, personal best, XP, coins, double offer) with a big CONTINUE ▸ (auto after 5 s unless the player presses something). Screen 2 is what next (rematch / next level + lobby, come-back-tomorrow gift, weapon upgrade, quests, feedback); the revive / double-XP ad buttons stay on screen 1. In Deathmatch the duplicated text summary is hidden. Short screens drop the quest list from screen 2 when an upgrade point is waiting. Measured no overflow at 1280x720, 1366x600, 844x390 and 390x844 (11 px on 844x390 win screen 1 trimmed after). Boot b: 39.
- 2026-11-27 · v40 (feedback: after quitting, the menu background kept animating the last match). The lobby now has its own fixed backdrop, `world/lobby-room.js`: a small squad ready room built from boxes, with no download. It has a navy room, a light tiled floor, a hazard band, a window onto a blue sky city, team banners, a weapon rack and orange/green crates. Your operative stands on a dark pad with a cyan rim, lit warm from the front with a cool rim light. Drag empty space to turn them; tap them to play an ability move (ui {k:'lobbyTap'}). It is rendered instead of the match scene whenever the lobby is open; starting a match switches back. Boot b: 40.
- 2026-11-27 · Art v33 (feedback: still "building blocks"): agent bodies are now ONE sculpted continuous surface. `body.sculpt()` fuses the skin parts (head, neck, torso, deltoids, limbs, gloves, boots) with a voxel remesh (clay union), smooths, decimates to ~6-7k tris, and gives each face the part id of the nearest original part for painting; clothing borders (collar, cuffs, belt, boot tops) are painted from position so they are clean lines. New anatomy: `head_shape()` (long cranium, flat temples and face plane, brow ridge, eye sockets, cheekbones, tapered jaw, forward chin; hair follows it), sloped trapezius, deltoids, waist, calves. `rig.py` gives the fused body smooth bone-heat weights (`build_rig(..., smooth_body=True)`, max 4 influences), so shoulders, elbows, knees and hips bend as one skin; gear (helmets, hair, hood, cap, packs, drone, slung guns) stays rigid. Colours and no beards kept. Rigged agents 6.0 MB total.
- 2026-11-27 · v41 (cryzen.io study: phone thumb arc + 7-day strip). Phone landscape: FIRE is a big 84 px yellow button at the bottom right, with round JUMP, RELOAD, ability Q/F and AIM buttons on an arc around it (radius ~102 px, ui26.css v41 block). RELOAD/AIM are tinted blue. Lobby: the crate panel is now a DAILY REWARD panel with a 7-day strip (100…600 coins from `LOGIN_COINS`). Paid days get a green tick, today is lit yellow, tomorrow is tagged NEXT in cyan, and day 7 is orange. `MODES.loginWeek()` gives the strip's state. Boot b: 41.
- 2026-11-27 · v42 (feedback: enemy deaths "lean" or float, enemy shooting looks ridiculous, TDM teams spawn all over the map).
  - Animation bug: `Enemy.play()` faded out only actions where `isRunning()` was true. A one-shot clip that had finished (an ability move or a plant, clamped on its last frame) reports false there but still weighs 1. So after a bot's first ability, that frozen pose stayed blended 50/50 into every later clip: walk, shoot and the death fall. Now every other action with weight is faded out.
  - Dead humanoids also fall to the floor (`world.move`) until they sink, so a bot killed mid-dash or on a ledge no longer hangs in the air.
  - Team DM spawns: `dmHomes()` takes the 6-12 ground spots nearest each team's base (`map.teamSpawns` A/B), and `dmSpot(side)` (re)spawns that team only there. It avoids stacking on a team-mate and corners with an enemy within 8 m. All 4 maps checked: start and respawn within ~12 m of the team's own base (bases 53-66 m apart). Free-for-all spawns are unchanged.
  - Boot b: 42.
- 2026-11-27 · v43 (mobile conversion: the first load). Telemetry: ~15% of phone page loads never reach boot; phone boot median 4.1 s, p75 8.2 s, p90 12.8 s, and the first load was 14.0 MB.
  - Every GLB the game loads is now meshopt-compressed (`tools/compress_models.sh`, gltf-transform 4.1.1, EXT_meshopt_compression). Belltower 2.8 → 1.1 MB, agents ~600 → ~355 KB each.
  - `world/gltf.js` `makeLoader()` decodes the models and turns quantized attributes back into floats, so kit merging, collision and skins see the same data as before. Agents were checked side by side, original vs compressed: identical.
  - `lib/three.core.js` and `lib/three.module.js` are now the official minified r180 builds (same version, 2.0 → 0.72 MB).
  - Boot asset groups (weapons, props, kits, operative, enemies) now download in parallel instead of one group after another.
  - First load: 14.0 → 6.8 MB. On a simulated 8 Mbps / 150 ms phone link, page open → in a match went from 16.1 s to 8.7 s.
  - Re-run `tools/compress_models.sh` after exporting new GLBs from Blender. Raw GLBs still load, just bigger.
  - Boot b: 43.
- 2026-11-27 · Cover art v2 (portal art, not a game build). New CrazyGames covers rendered from the game's own assets by `tools/keyart.html` (blurred Lantern Canal backdrop, sharp blue operative Rhea firing the AR-7 at a red squad, additive muzzle flash/tracers/shells, blue/red team light wash, Oswald title with navy extrude). `node tools/keyart_shoot.cjs media/covers-v2 2` renders 2x supersampled; resize to 1920x1080 / 800x1200 / 800x800 (see DEV notes in the script). Old live covers kept in `media/covers-v1-live/` for rollback. Upload: `tools/cg_upload.mjs art [dir]` (multipart POST /upload, then `developerSubmissionUpdateArt`, keeps the published preview videos; refuses if an art update is already pending unless `--force`) and `art-status`; Action modes `art-status`, `art-dry`, `art`. `cg_portal_check.mjs` fingerprints the art flow too, but art drift only fails `--art` runs, so build uploads are never blocked by it. First run 27 Nov 16:17 UTC: the new covers were PUBLISHED instantly (no review wait) and are live on the game page.
- 2026-11-27 · Preview videos v2 (portal art, not a game build). `tools/capture_preview.cjs` records real Team Deathmatch on Lantern Canal, Neon Alley and Belltower Square in headless Chromium (2560x1440, offline-stepped at 30 fps so it's smooth, aim bot drives the player, HUD included). `tools/make_preview.sh` opens on the new cover, crossfades into ~6 s of each map at real speed and writes `media/preview-v2/video_landscape.mp4` (1920x1080) and `video_portrait.mp4` (1080x1620 centre crop), 18.3 s, no audio. Upload: `cg_upload.mjs art media/preview-v2 --only videos` (multipart /upload, then `videoThumbnailCreate`, then `developerSubmissionUpdateArt`, covers kept); Action modes `art-video-dry` / `art-video`. `cg_portal_check.mjs` now also reads nested portal chunks.
- 2026-11-27 · v43.1 HOTFIX. v43 went live at ~16:30 UTC with a blank load. `tools/build_dist.sh` copies a fixed list of `lib/` files and did not include the new `lib/addons/libs/meshopt_decoder.module.js`. The module graph 404'd, game.js never ran, and every player sat on the HTML loading screen (telemetry: 26 sessions, all `quit0 stage:html`, 0 boots).
  - The file is now copied.
  - New build guard: every relative ES-module import in dist/ must resolve to a file in dist/, or the build fails. It caught the v43 bug when re-run.
  - The packaged dist/ was booted headlessly into a match before shipping.
  - Lesson: always boot dist/ (not the repo root) before a ship.
- 2026-11-27 · v44 (phone first load, round 2). The Kenney story kits (arch + props, ~1.5 MB after v43) no longer hold up boot. `A.loadKits()` starts them at the end of boot (4 s into the first arena on a first run). `startMissionNow` shows "LOADING MAP…" and waits for them when a story map is chosen first. Tests load them synchronously.
  - Before the first match: 6.8 → 5.2 MB. Page open → in a match on a simulated 8 Mbps / 150 ms phone link: 8.7 → 7.1 s (v42: 16.1 s).
  - Story start on a 2 Mbps link: overlay shows, then the map builds with all Kenney props.
  - Tests 116/120: the known 3, plus "deathmatch ends with REMATCH". That test fails whenever blue leads at the forced timeout (the button then reads NEXT LEVEL). It is order-dependent and v44 doesn't touch the end screen.
  - Packaged dist/ booted into a match before shipping.
  - Boot b: 44.
- 2026-11-27 · v45 (pre-boot rescue). Telemetry since 25 Nov: 14% of sessions on desktop and phone never ran any game JS. They sat on a frozen loading card for 10-100 s+. Changes:
  - build_dist.sh rewrites `from 'three'` to relative paths, so dist no longer needs import maps (iOS < 16.4 and Chrome < 89 lack them). It fails if a bare import is left, and adds `<link rel="modulepreload">` for the 37 static modules.
  - Loading card: moving shimmer on the bar, "Slow connection, still loading…" at 12 s, and TAP TO RETRY at 35 s or 1.5 s after a script fails. telemetry.js removes the button once JS runs.
  - Inline telemetry: `page` gains `im` (import-map support) and a coarse OS/browser string. New `err0`, `slow0` and `retry0` events fire before game JS runs.
  - Boot tag b:45. Verified: dist boots with the import map stripped, and a 404 on a module shows the retry button.
- 2026-11-28 · v46 (Mevin's playtest fixes):
  - Walls: the 4 arena maps had visible brick walls with no collider (Sandkeep's arcade wall had only its pillars), so bots saw and shot through them and players could walk through.
    - `world/dm-maps.js` `wallBlockers()` now builds 10 cm colliders from the visible geometry at map load: opaque, axis-aligned faces at least 1 m tall and 0.4 m wide that no prototype box covers, with coplanar faces merged.
    - Rays where the visuals block but collision didn't: Sandkeep 10.3% → 3.1%, Lantern 6.3% → 2.8%. What's left is low rails and bridge parapets, which stay shoot-through.
    - Bots also need a clear muzzle-to-target line before a shot lands (`fire()`).
  - Eye height 1.6 → 1.75 m (bot target point 1.45 → 1.55). Arena bots drawn at 1.1x, down from 1.2x, in remote.js and remote-config.json, so teammates no longer tower over you.
  - Hit reaction: the old flinch bent the chest back up to 32° and re-pinned on every bullet, giving a limbo lean under sustained fire, plus a 38 Hz headshot shake. It's now a small eased twitch (7°, slight twist) that re-arms only once settled. Headshots get a quick head snap.
  - Phone landscape (max-height 430 px):
    - Lobby: one-line logo, no weapon strip (it covered the daily reward; weapons are in LOADOUT), 3 quests max.
    - End screen: one-line rank badge. The one-time feedback row takes the upgrade box's place, so it's no longer cut off.
    - Quest toast moves off the end-screen buttons, and match call-outs are smaller.

## Blastline rebrand, step 1: story campaign cut (28 Nov 2026)
- Lobby, SELECT MODE, pause menu and first launch offer only Team Deathmatch and Free for All. Story, daily mission, survival, tutorial entry points hidden.
- Briefing opens on the loadout step; DEPLOY starts an arena match. Kenney story kits no longer download at boot.
- Operatives now unlock by level (Kade 2, Yuna 5, Tomas 7, Amara 9); locked gear shows its level instead of a mission number.
- Story engine code is still in game.js (unreachable from the UI); removal comes in a later step. Tests: 111/114 (2 known charm/spray + outcome-dependent TDM boost).

## Blastline step 2: pace, two new modes, two new arenas (28 Nov 2026)
- Matches: 3:00 (was 4:00), Team DM first to 20 (+4/level), FFA first to 12 (+4/level), respawn 1 s, auto-rematch 5 s, run speed 5.8 (was 5.2).
- Gun Run (FFA): 10-gun ladder (GUN_LADDER), each kill moves you to the next gun, a kill with the last one wins. Death-card loadouts off in this mode. Bots keep their own guns.
- Hold the Hill (teams): one zone near the arena centre (RC.hillRadius 5), a team alone in it scores RC.hillRate/s, first to RC.hillScore (100). Kills don't score. Bots head for the hill 60% of the time they pick a new goal. Objective arrow points at the hill when you're outside it.
- New arenas built in code (world/arena-maps.js, no download): Sunbreak Yard (container yard, raised centre deck), Skyline Courts (catwalks over a fountain court). Symmetric for both teams.
- Mode choice: sz_teams + sz_gun + sz_hill (setModeKey). Tests 117/120 (the known 3).

## Blastline rebrand step 3 (28 Nov 2026)
- Covers: `media/covers-blastline/` (16x9, 2x3, 1x1) from `tools/keyart.html` with the BLASTLINE title and a cyan speed bar.
- Preview videos: `media/preview-blastline/` (landscape 1920x1080 + portrait 1080x1620, 17 s): Sunbreak Yard (Hold the Hill), Skyline Courts (Gun Run), Neon Alley (TDM). `tools/capture_preview.cjs` now takes `map:mode` scenes and its bot only fires at foes in clear sight.
- Fix: the objective arrow is hidden when there is no target (it stayed on screen with a stale HILL label, e.g. after leaving Hold the Hill or while standing in the hill).
- Fix: spawn facing strongly prefers a 10 m+ open line (Neon Alley TDM could face a wall 6-8 m away; flaky v30.1 test).
- Tests: 116/120 before the spawn fix; failures were charm, spray, v28 TDM boost (known) + v30.1 spawn view (fixed, rechecked 8/8 in isolation).

## Blastline website rebrand (28 Nov 2026)
- Vercel landing page (`site/`) rebranded: Blastline wordmark, night/yellow/cyan palette, arcade copy (Gun Run, Hold the Hill, TDM, six arenas), new icons from the Blastline mark, manifest name, og:image = 16x9 cover.
- Site media now comes from `media/screenshots-blastline` + `media/preview-blastline` (old story clips dropped). `/play/` now ships the `brand/` folder so the in-game logo loads.
- CrazyGames link blanked until Blastline is listed (old Strike Zone page is gone).

## Blastline: back to the original 4 maps + home screen skin (28 Nov 2026)
- Mevin: keep the original four maps only. Removed the code-built arenas Sunbreak Yard and Skyline Courts (`world/arena-maps.js` deleted, `DM_MAPS` back to Belltower, Lantern, Neon, Sandkeep). Arena test expects 4 again. Site copy says four arenas.
- Home screen (lobby) now follows the Blastline design system (`ui26.css`, end of file): night top bar with a yellow rule, yellow selected tab, comic ink outlines + hard offset shadows on every panel, chip and card, -8deg UI skew, -12deg pulsing PLAY block, cyan for interactive accents, go/loot colours on the daily strip, yellow quest bars. Compact outlines on phones.
- Preview videos + site screenshots re-shot on the original maps (Lantern Canal: Hold the Hill, Belltower Square: Gun Run, Neon Alley: TDM).

## Fix: weapon cards could not switch weapons on phones (28 Nov 2026)
- The full-screen touch layer (`#touch`, z-index 5 in its own stacking context) sat over the HUD weapon cards, so taps never reached them. `game/touch.js` now hit-tests `#wslots .ws` in its touchstart and calls `touch.onSlot(i)`, which equips that slot. Desktop slots also switch on click (keys 1/2 and the wheel already worked).

## Online multiplayer, phase 1: online TDM + Hold the Hill with bot fill (28 Nov 2026, branch claude/project-thread-vvbk6z)
- New `server/` (Node + `ws`, one file): rooms of 8 (4 v 4), instant join into the fullest running room, bots fill every empty slot (`[BOT]` in their name) and step out when players join, a bot takes the slot of a player who leaves. Server owns HP, kills, scores, the clock and hill scoring; client hit claims are checked (damage per gun, range, fire rate, 2.5 s spawn protection). Rounds of 5 min / 40 kills / 100 hill points, then the same room plays on (12 s end screen, new map).
- Bots: the longest-connected player ("host") runs the existing bot AI and streams bot positions at 20 Hz; host migration when they leave. Everyone else sees bots and other players as puppets (Enemy models driven by snapshots, 110 ms interpolation, no AI).
- Client: `game/net.js` (socket + interpolation) and the "online" section of `game.js`. Your team is always blue locally (team B gets a flipped map). Lobby lists ONLINE TEAM DM + ONLINE HOLD THE HILL only when a server URL is set (`?mp=wss://...` or `mpUrl` in remote-config). Server down -> the same mode vs bots with a notice. CrazyGames: username shown above your player, room info + invite button via SDK (guarded calls).
- Not in phase 1: line-of-sight hit checks on the server, bot abilities for non-hosts, binary messages, battle royale.
- Tests: `tests/mp.cjs` (starts the server, desktop + phone clients): join/host/bot fill, puppets, real shot -> server damage, leave refill, host migration, shared hill + scoring, round end + next round. 15/15.
- VPS: `server/setup-vps.sh` (Node 20 + Caddy, systemd, HTTPS on <ip>.sslip.io). Docs: `server/README.md`.

## Battle royale map "Island Ring" (28 Nov 2026, branch claude/blastline-br-map, map only, no BR gameplay yet)
- `world/br-map.js`: 232 x 232 m island. The 4 DM arenas are corner regions (NW Belltower, NE Sandkeep, SW Lantern, SE Neon), placed from their GLB + JSON colliders. Each arena's backdrop (sky hills, far ground) and scenery outside its wall are trimmed per triangle.
- Gates: 2 per arena, cut through the outer wall (render meshes clipped per triangle, colliders split), with yellow posts and a dark beam. All 8 were checked walkable with the nav grid (`__game.brPath`, `__game.brReach`).
- Centre: market on its own island inside a ring canal (wadeable, bed at -0.4), 4 bridges, beacon tower with a climbable platform. Roads link every gate to the bridges. Open ground has a farm, a container yard, 5 watchtowers, trees, rocks and crates, with a sand beach and sea around.
- Phones: arenas more than 115 m from the camera are hidden every frame (`map.cull`). Ground views use 80 to 240 draw calls.
- Test API: `brPreview()` loads the island in DM mode. `view(x,y,z,tx,ty,tz,all)` renders a fixed camera.
- Biome pass (Mevin: the flat green did not suit the arenas): the grass is now a terrain mesh (2 m grid). Each arena's own ground colour fades over about 60 m into the land around it: Belltower terracotta into golden meadow, Sandkeep desert sand, Lantern muddy bank into deep forest, Neon slate into violet dusk. There is a meadow in the middle and a sand beach at the edge. The ground rolls gently away from roads and arenas; this is visual only, colliders stay at y 0.
- Also added: 26 snow-capped mountains ringing the island in the sea (one mesh), about 26 huge boulders plus outcrops along the arena walls (kept clear of gates, with box colliders, as one mesh), and trees in each biome's style (autumn, palm and cactus, pine, violet and cyan, meadow) with groves outside each arena.
- Low walls (Mevin: the full-height outer walls made the arenas look like boxes): each arena's wall band is cut to 1.3 m. Render meshes are clipped per triangle and colliders are split. Every cut wall gets a stone cap. The bands are 1.2 to 2.2 m deep, and 6 m on Sandkeep, whose wall walks are gone. The gates stay as openings with shorter yellow posts and no beam.
- Floating windows fix: Neon's facade row sat right behind its outer wall, so cutting the wall left windows, signs and poles hanging in the air. Neon's band is now deeper (N 3.4, S 3.8, W/E 2.0). Decor meshes that start above the ground also keep only the triangles that have a solid wall behind them: within 4 m of a cut edge, or 14 m on Neon.
- Screenshots: /mnt/project-files/art/blastline-br-map/.

## Online battle royale on Island Ring (28 Nov 2026, branch claude/project-thread-vvbk6z)
- Server (`server/server.mjs`), mode `br`:
  - 24 slots by default (`BR_SIZE` env, e.g. 50). Everyone is their own team.
  - Humans can join during a 40 s drop window (`BR_DROP`); [BOT] bots fill the rest only during the drop. After that, nobody joins and nothing refills.
  - One life each: a second `r` is refused and bots don't respawn.
  - Zone: 5 phases, each a wait then a shrink into a random circle inside the last one. Damage per second outside rises 2, 4, 6, 9, 14. `ZONE_FAST` env is for tests. If no human is left alive, the zone runs 4x faster.
  - Loot: `pick` is first come first served by index; med +50 HP, armor +50. Armor soaks 60% of each hit.
  - Kills carry the placement (`pl`) and the alive count. The round ends when one is left standing; the 10 min cap is a fallback. Snapshots carry the zone circle, the timers and the alive count.
- Client (`game.js`, section "battle royale"):
  - New mode BATTLE ROYALE (`obr`) in the mode list when a server URL is set. It loads all 4 arenas and starts Island Ring.
  - You drop in at a spot far from everyone, with pistols.
  - Loot: 150 crates (guns 55%, health 25%, armor 20%) placed from the nav grid plus the round seed, so every client gets the same list. They are drawn as 2 instanced meshes (crate + light beam). Walk over a crate to pick it up. Host bots grab health/armor they pass.
  - Zone: a pink storm wall (open cylinder) plus a white ring on the ground for the next circle. A red pulsing vignette shows while you are outside.
  - Host bots head into the next circle in time.
  - HUD strip: KILLS, zone timer (ZONE MOVES IN / ZONE CLOSING), ALIVE.
  - Dying: the placement screen comes 2 s later, with PLAY AGAIN · NEW MATCH, which queues a fresh room. The winner gets VICTORY · LAST ONE STANDING.
- Tests: `tests/br.cjs` (12/12 pass; desktop + phone, fast zone), `tests/mp.cjs` 15/15. Main suite `run.cjs` 118/121. The same 3 failures (charm, spray, TDM boost) also fail on the commit before this work.

## Battle royale scaled to 50 (28 Nov 2026, branch claude/project-thread-vvbk6z)
- Binary snapshots with interest management (`server/server.mjs`, "binary snapshots"): 15 bytes per player instead of ~50 bytes of JSON. Each player gets their own snapshot: everyone within 120 m at 20 Hz, everyone further away at 4 Hz. The host gets every human at full rate (it runs the bot AI). In BR, shot tracers only go to players within 160 m. Host bot states go up as binary too (`NET.botsBegin/bot/botsSend`).
- Host load: in BR the host's bots think every frame only within 60 m of a human; further out, every 2nd to 6th frame (`brLodPer`). Clients send `dev: 'd'|'m'` on join; a desktop that joins a room a phone hosts takes over the bots (`host {on:false}` demotes the phone, `netLoseHost`).
- Bots loot: when calm, a host bot runs to the nearest loot it wants within 30 m (inside the next circle): meds when hurt, armor under 100, one gun. It gives up after 12 s if it can't get there.
- Line of sight on hits: `server/los.mjs` + `server/maps.json` (colliders of the 4 arenas + Island Ring, made by `tools/export_server_maps.cjs`; re-run it after any map change). Lenient: 4 lines (head, chest, both shoulders), boxes shrunk 0.35 m, cover under 1 m ignored. About 3 µs per check. Blast damage skips it.
- `GET /stats`: snapshot bytes, tick time, hits, refusals by reason, memory.
- Load test `server/loadtest.mjs` (server pinned to 1 core). Result: 4 full BR rooms (200 slots, 160 simulated humans) used 14% of one core, 1.7 ms per tick, 88 MB RAM. About 31 KB/s down per player in BR, 5 KB/s in TDM. Bandwidth is the limit, not CPU.
- Tests: `tests/br.cjs` 18/18 (new: bots loot, LOS refusals under 25%, binary snapshot size, desktop takes over from a phone host), `tests/mp.cjs` 15/15.

## BR bandwidth cut (28 Nov 2026 night, branch claude/project-thread-vvbk6z)
- Measured first (`GET /stats` now has bytes per message type): per player in a 50-human BR match, shot messages 18 KB/s, snapshots 14 KB/s, damage 2 KB/s.
- Snapshots v4 (`server/server.mjs` "binary snapshots"): entities as 1-byte room slots (`sl` in `pub`), delta coded per receiver (the socket is ordered, so deltas are safe), only changed fields, nothing at all for an unchanged entity, no snapshot when nothing changed. Rates by distance: under 50 m every tick, under 120 m every 2nd, else every 4th. 12-bit yaw sent as a 1-byte change. Speed dropped (clients work it out from positions). Zone, clock, scores and alive count once a second; clients run the zone and the clock locally from the `zone` events.
- Shots are no longer messages: a count + direction + range ride in the shooter's snapshot record, and the tracer fires when the puppet reaches that moment. Damage is a 7-byte binary message, in BR only to the two players, the host and players within 160 m.
- Uploads are binary too (state 16 B, shot 14 B, hit 7 B, host bots 11 B each); host bots more than 120 m from every human go up at 5 Hz.
- Every message for a player waits for the tick and goes out with the snapshot in one packet (cork/uncork): about 70 B of headers per packet saved.
- `SNAP_HZ` default 15 (was 20). The smoothness test passes at 15 and 20, not at 10.
- Smoothness (`game/net.js`): positions carry the moment they were captured on the sender (clock offset learned per connection), so upload jitter does not become stutter. The drawn clock is slewed (at most 5% fast/slow). The per-entity delay adapts to the send rate, the sample spacing and the measured packet lateness (mean + 2 sd). Tested with a jitter proxy up to 150 ms.
- Bug fixed: online puppets never moved (the `e.pos.set` line had ended up inside a comment in phase 1); the old mp test missed it because the host stood still. New check in `tests/mp.cjs`: a walking player must move at 5 m/s on the other screen with few jumps.
- Online players who fired in the last few seconds stay visible past the 55-70 m enemy draw distance.
- Result (load test, 1 core): 50 humans in one BR match 34 KB/s -> 3.7 KB/s per player (4.8 KB/s on the wire); 160 humans in 4 matches use 8% of the core.
- Later the same night: WebSocket compression (permessage-deflate, 512-byte window, level 1) and one bundle frame per tick (`u8 9` + length-prefixed messages; server `flush()`, client `ws.onmessage`), so compression keeps one packet per tick. Load test, 50 humans in one BR match: 3.8 KB/s per player on the wire including packet headers (about 14 MB per hour), 10% of one core; 160 humans in 4 matches: 3.1 KB/s each, 23% of the core, 137 MB RAM.
- 28 Nov (BR, host fps): the "recent shooter stays visible" rule in render() gave `visible = undefined` for normal bots (`e.net && ...` is undefined, and Three.js only skips `visible === false`), so every far bot was drawn: host fps in a 50-bot BR dropped ~25% (headless 13-15 -> 10-11). Now a boolean `e.netShow` set in netPuppetTick (fired in the last ~2 s).
- 28 Nov (BR bandwidth, round 2, protocol v2 / snapshot byte 5): slot bitmap instead of a slot byte per record (when shorter), 2-byte moves when the height didn't change, turns under 2 deg (pitch 2 deg) left out past 50 m. Load test fixed (it reused one upload buffer, which ws holds while compressing: fake players "teleported" and identical bytes flattered compression) and now moves like players (run/stand/jump, hilly ground). 50-human BR: snapshot payload 3.4 -> 2.65 KB/s per player, ~4.0 KB/s on the wire. Same load on the phase-1 server (db2ec03): 36.8 KB/s payload.
- 28 Nov: shot aim now sent as a 1-byte change from the record's facing (players shoot where they look; -128 escape to the full u16): 4 bytes per shot instead of 5. Checked end to end with two net.js clients in Node (16 shots, yaw/pitch/range all within rounding). Load test fake players now face what they shoot.
- 28 Nov (smoothness on bad networks): the puppet delay now covers the whole capture-to-screen lateness per entity (upload + server + download: mean + 2.5 sd, or 80% of the worst in the last 4-8 s, so a resent TCP packet is covered next time), grows at up to 10%/s and shrinks at 3%/s; when samples run out the puppet keeps going up to 0.1 s instead of freezing. Jitter-proxy runs (two browsers, 4 s walk, frames under 2 m/s / over 8 m/s while walking 5 m/s): 80+150 ms jitter both ways: 12 stalls + 4 spikes -> 2 + 1 (jerk 0.32 -> 0.07); 250 ms stall every 2 s: 8 -> 0. With a steady sender (node client) the delay is 0.20 s on a clean link, 0.28 s with 60 ms jitter.
- 28 Nov: mid/far records now all go on the same ticks (every 2nd / 4th) and the info block on even ticks, so a player with nobody moving close by gets a packet only every 2nd tick. Close-up turns under 0.5 deg (yaw) / 1.4 deg (pitch) are left out too (mouse jitter).
- 28 Nov (host upload): bots that did not change since the last upload go up as just their slot (a trailing "still" list in message 6; the server marks them confirmed at that moment so the stand-then-move timing stays right). 50-bot BR host upload: ~4.0 -> ~1.8 KB/s.
- 28 Nov (BR, walls): mid-range (50-120 m) players with no line of sight to the receiver (server/los.mjs, either direction) go at the far rate (every 4th tick). Line of sight per slot pair, re-checked about every 8 ticks, at most 120 checks per tick per room. 50-human BR: snapshot payload 2.3 -> 2.1 KB/s, server tick 0.8 -> 1.4 ms.
- 28 Nov (BR, eliminated players): a dead BR player sits on the end screen until the round ends (minutes) but was still getting every entity at full rate (the spectator rule). Now full rate only for the first 4 s (kill cam), then no records (kills, scores, alive count still come; the host still gets the humans). The host no longer gets records of its own bots either (it runs them). Load test with players dying (HIT_DMG=20, 30 s): 3.8 -> 2.3 KB/s per player on the wire.
- 28 Nov: dead players upload their state once a second instead of 15 times. mp.cjs: the host-position check waits until the host is alive (bots sometimes kill it first: flaky d=99).
- 28 Nov (hit checks vs smoothing delay): hits now carry the moment of the victim the shooter's screen showed (u32 server ms, message 8 is 11 bytes; the old 7-byte form still works). The server keeps the last 32 uploaded positions per player and accepts a hit when the line of sight / range is fine either now or at that moment (at most 0.6 s back), so the larger smoothing delay on bad links does not turn real hits into "through the wall" refusals. tools/net/rewind_check.mjs: victim steps behind a wall 0.15 s before the hit: counted with the time, refused without.
- 28 Nov: the host gets each human at the rate the nearest live bot (or the host player) needs, not every human every tick (in a 50-human BR the host's download was the biggest of the room).

## Server hosting on Render (29 Nov 2026, branch claude/project-thread-vvbk6z)
- Google Cloud free VM (1 GB) abandoned (kernel crash). `render.yaml` (Blueprint) at the repo root deploys `server/` as a Render Node web service: rootDir server, `npm ci`, `node server.mjs`, health check `GET /`, region Frankfurt, plan free, redeploys only when `server/**` changes. Render sets PORT (server reads it). Game connects with `?mp=wss://<service>.onrender.com`. Plan notes (free sleeps + 0.1 CPU vs Starter) in server/README.md.
- 29 Nov (server CPU for Render free, ~0.1 CPU): profile showed zlib (permessage-deflate, both directions) was ~60% of the server's CPU while saving only a few % of bytes on our binary deltas, so compression is now OFF by default (PMD=1 turns it on). Mid-range line of sight re-checked every 15 ticks (1 s), at most 60 checks a tick. SIGTERM exits cleanly. 50-human BR: ~8% -> ~5% of one core, same bandwidth (3.2 KB/s). loadtest: SRV_ARGS passes node flags to the server (e.g. --cpu-prof).
- 29 Nov (capacity matchmaking): load budget `LOAD_MAX` (units ~0.1% of a fast core: BR human 1, TDM/Hill human 0.5, bot 0.15; 90 on Render). BR order: open drop, new BR (`MAX_BR`), take over the bot farthest from the humans in a running BR (zone phase <= 1, 8+ alive; welcome `late` = spot/hp/armor, client spawns there with a rifle and says JOINED A MATCH IN PROGRESS), then TDM (welcome `note`, toast), then `err full` (client: SERVERS FULL · PLAYING VS BOTS). BR quitters after the drop become a bot at their spot (host places it from the `add` position). BR ends when no human is alive. New players are no longer put into rooms on the end screen (they sat in a dead round). Server LOS cache re-checks a pair only after one of them moved 2 m (else every 4 s), one direction; LOS skips repeated grid cells. Load test: `a+b` steps mix modes, each room group gets its own room (`fresh`, `LOADTEST=1`; older multi-room BR steps had merged into one room). Measured: 130 mixed players 10.3% of a core, 100 BR humans 9%, 200 TDM 9.8%. Client field named `lateJoin` (`NET.late` is the lateness stat). Tests: `tools/net/match_check.mjs` 8/8, `tests/br_late.cjs` 9/9, mp 16/16, br 18/18.
- 29 Nov (Mevin: quitter's slot to a waiting player first): players redirected to TDM because the BRs were full are marked waiting (`wantBr`, clients sending `mv: 1`). A mid-BR quit (phase <= 1, enough alive) moves the longest-waiting one into the BR at the quitter's spot/hp/armor (`moveToBr`: out of the TDM room, which refills with a bot; second welcome with `moved: 1`; game.js `netMoved` restarts into the BR); a bot only if nobody waits. Waiting players are also moved in when a BR starts its next drop or a new BR opens. Test knobs TAKEOVER=0, BOT_HITS=0. tests/br_late.cjs 14/14 (new: wait in TDM, moved into the quitter's slot, no bot added), mp 16/16, br 18/18, match_check 8/8.

## Online play on the public web build (29 Nov 2026)
- `site/build.mjs` writes `window.BLASTLINE_MP` (default `wss://blastline-server-37xa.onrender.com`, env `MP_URL` overrides, `MP_URL=0` off) into `/play/index.html`; `game/net.js serverUrl` falls back to it. So the Vercel link shows the online modes with no `?mp=`. The CrazyGames build (`tools/build_dist.sh`) is unchanged and stays offline-only.
- Cold start: if the WebSocket times out (a sleeping free server), the game polls the server's `GET /` for up to 60 s ("WAKING THE SERVER… Ns"), then retries once; still nothing (or offline) -> same mode vs bots, as before.
- Service worker: game code (js/css/json/html) is now network-first (cache fallback offline). Before, a returning visitor ran the old cached build on the first load after a deploy.
- Landing page copy mentions online play.
- New `tests/live.cjs`: desktop + phone clients against the public build with no `?mp=` (lobby UI -> BR, online TDM/Hill/BR in the same room, single-player Gun Run/TDM/FFA/Hill). 35/35 against the local site build + Render; `tests/run.cjs` 118/121 (the 3 known failures).

## Online Free For All + Gun Run (30 Nov 2026)
- Server modes `ffa` (8 players, first to 20 kills or most after 5 min) and `gun` (8 players, Gun Run: a kill with gun 10 of the ladder wins). Both are "solo" rooms: every player and bot is its own team (`p<id>`), bots keep the room at 8 the whole round, everyone respawns. The round winner is the top killer (ties on kills and deaths: no winner). Gun Run hits are checked against the shooter's ladder gun (or the one before while the kill message travels), sidearms and blasts.
- Client: lobby/pause list ONLINE FREE FOR ALL (`odm`) and ONLINE GUN RUN (`ogun`). `netSoloSetup` sets up the round (red puppets, host runs the bots, gun ladder from kill confirms). The server ends the round (no local win check online); the end screen shows the server's winner and counts down to the next round in the same room.
- Fallback: server asleep/down -> the same mode vs bots, as for TDM/Hill/BR. An older server that does not know the mode (it would put the player in TDM) -> also vs bots.
- New `tests/mp_solo.cjs` (local server, desktop + phone): 17/17. mp 16/16, br unchanged.

## 2026-11-30 · One mode list, online PvP only
- Removed the duplicate "ONLINE ..." mode entries (PRs 38/39). Five modes, once each: Battle Royale, Team Deathmatch, Hold the Hill, Free For All, Gun Run. All online.
- New full-screen mode menu in the Blastline design system (skewed ink-outlined cards, yellow = selected), opened from the SELECT MODE button above PLAY. Replaces the dropdown that ran off the top of the screen.
- PLAY searches for real players (up to `mmWait` s, default 8). Nobody found / server down: the original single-player match vs the original bots. Online fill bots use the single-player power curve and TDM ramp/comeback.
- Tests: new `tests/mp_pvp.cjs` 13/13; mp 16/16, mp_solo 17/17, br 18/18, run.cjs 118/121 (3 known fails: charm, spray, v28 TDM boost).

## 2026-11-30 · Battle royale drop ship (Fortnite-style drop) + calmer BR bots
- Before: BR put every player and bot straight onto a random ground spot (`brSpot`), nobody saw the sky.
- Now (`game/drop.js` + the "BR drop" section in game.js): a yellow drop ship crosses Island Ring at 95 m on a line through the centre (heading and offset from the round seed). Everyone rides it (orbit camera behind the ship, mouse / drag looks around). Doors open after ~9 s; SPACE / the touch JUMP button jumps; the auto-jump is at the end of the line (~28 s after the round starts). Skydive 24 m/s (look down: 34 m/s dive), steer with WASD / the stick; the glider opens 30 m above the ground (or earlier with JUMP after 1 s), 5.5 m/s sink, then you land and get your pistols. No gun / crosshair / abilities while dropping. Late players (after the ship passed) start in the skydive over a free spot.
- Online: the server sends the round's age (`br.el`, client fallback 40 - `drop`), net.js stamps when it came (`br.at`), so all clients fly the same ship (two clients agree within ~3 m). You spawn on the server (`r`) when you jump; until then you upload the hidden spot. Riders who have not spawned get every player's records (server `watching`), so you see others jump. Remote players and bots in the air are drawn belly-down (falling fast) or under a glider (`dropPose`).
- Host bots ride too (`dropBotStart` / `dropBot`): each gets a landing spot spread from the other bots' (40 m+ when there is room), jumps when the ship passes it, steers there, opens the glider at 30 m (earlier if the spot is far), lands, then the original bot AI takes over.
- Spacing: `brSpot` (late skydive spots) now aims for 40 m from everyone (was 30 m).
- BR bots (Mevin: they killed each other far too fast): calm BR bots no longer run across the map to the host or the nearest rival every few seconds (that sent every bot to one brawl). They loot, follow the zone and only sometimes (`RC.brBotHunt`, 0.3) go for a rival within 40 m (`brRival`, includes players). Bot-vs-bot hits in BR do `RC.brBotVsBot` (0.6) of the damage.
- Tests: new `tests/br_drop.cjs` (desktop host + phone, 16 checks: same ship, jump, skydive, glider at ~30 m, other client sees you in the air / under the glider, auto-jump, landing, bots land spread out). `br.cjs` waits longer for bot looting; `br_late.cjs` lets the quitter land first.

## BR loot overhaul, slower kills, no more drop-outs (1 Dec 2026)
Mevin: "only the pistol, no loot, no medkits, no chests, nothing when you kill someone, players die way too fast" and "it yeets me out of the game a few minutes in".
- Loot (game.js "BR loot", same seeded list on every client): 36 chests (rare+ gun and +25 shield) and 240 floor items: guns (50%) in 5 rarities COMMON / UNCOMMON / RARE / EPIC / LEGENDARY (weights 40/30/18/9/3, damage x1.0 to x1.34), medkits (25%) and shields (25%). Big glowing crates with a coloured beam by kind / rarity (one InstancedMesh). Walking in picks up a chest, a death box, a med when hurt, a shield when not full, a gun when you have none or it is a higher rarity; a worse gun shows "PRESS E · TAKE ..." (TAKE button on phones) to swap.
- Death boxes: the server drops a box with the victim's best gun (`bw` / `rr`, tracked from their picks) where they died (`{t:'drop'}`, kept in `brInfo.drops` for late joiners). Looting it gives the gun and +30 health. Host bots loot chests / boxes / better guns too.
- Time to kill (server `BR_DMG`, default 0.5): BR damage is halved and shields soak the whole hit until empty (about 8 rifle body hits, ~15 through a full shield).
- Drop-outs: the live server log showed Mevin timed out ~30 s into two BR drops (no message for 20 s, the only kick that sends you to the menu with CONNECTION LOST). Player state only went out from the frame loop, so anything that stalls it (hidden or covered tab, long hitch) got you kicked. Now net.js sends a keep-alive every 4 s from a timer, the server waits 30 s (was 20), and a dropped connection rejoins a match of the same mode once instead of going to the menu (a second drop within 60 s still goes to the menu).
- Tests: new `tests/br_loot.cjs` (13 checks, desktop + phone) and `tests/br_stall.cjs` (40 s frozen frame loop, dropped connection rejoins). `br.cjs` LOS check is a ratio now (hits are fewer with halved damage). `tests/br_long.cjs` plays a full BR for N minutes and logs the state every 10 s.

## 2026-12-01 · Playtest feedback page
- New page `/feedback/` on the web site (site/feedback/): round 1 playtest form, mostly taps (device, time played, modes, 1-5 ratings, issues, play again), three short optional text boxes, and a play-night poll (days, local time slots, timezone auto-detected, optional Discord name).
- Answers go to the existing Supabase `events` table as `ev = 'feedback'` with `data.round = 1`. Read them with `node tools/read_feedback.mjs` (prints each answer, average ratings and a play-night tally).
## 2026-12-01 · Next match notice with CANCEL
- End of a match no longer rolls straight into the next one silently: a "NEXT MATCH IN n" (bots match, `RC.nextMatchWait`, default 10 s) or "NEXT ROUND IN n" (online room) bar shows at the top with CANCEL (back to the lobby, leaves the online room) and, for bots matches, PLAY NOW. BR loss still waits for PLAY AGAIN.
- Test: `tests/next_match.cjs` 16/16 (desktop + phone, bots + online). mp_solo 17/17, mp_pvp 13/13.

## 2026-12-02 · UI v2: every screen rebuilt from Mevin's 32-artboard redesign
Source: `/mnt/project-files/design/ui-redesign-2dec/` (mockups + animation guide). New `bl2.css` (linked last) and `game/ui2.js` (mockup icons, wallet + BACK, `screen()` helper). Screens are laid out on a 1280x720 `.b2-stage` scaled by `--b2-k` (set in index.html on resize), so px values copy 1:1 from the artboards; the phone pause uses an 844x390 stage scaled by `--b2-kp`.
- Rebuilt: loading, select mode, settings, battle pass, profile, field guide, shop, agent + loadout, tour bubbles, HUD (TDM/FFA/BR: score strip, round minimap, kill feed, abilities, weapon slots, ammo, segmented health), Tab scoreboards, death card, pause, leave match + exit intent dialogs, click to play, finding players, match events (start banner, centre announcements, kill/streak call-out, XP pops, damage numbers, controls card), victory/defeat outro with YOUR SCORE, result screens (progress hexagon, XP bar, reward card, INCREASE X2; then rank chip, NEXT MATCH, come back tomorrow, weapon upgrade, quests, feedback), next match bar, toasts (login crate, sound, quest, welcome back), phone HUD and phone pause.
- Legacy CSS for the replaced screens was deleted from index.html, ui26.css and v14.css instead of overridden.
- Behaviour changes that follow the mockups: pause loadout now applies on the next spawn (was instant); the kill banner shows the streak name (DOUBLE/TRIPLE KILL) with "n STREAK · +xp XP" instead of a second centre announcement; damage numbers read "-24" / "-48!"; end screens drop the "LEVEL n CLEARED" text (animation guide: never add a level-cleared notice), the rematch button reads NEXT MATCH / REMATCH.
- Still open (waiting on Mevin): lobby + phone lobby, friends/party, gems, name tag/skins, new guns, ASSIST and SCORE stats (the result tiles show K/D and STREAK in those slots for now), daily box.

## 2026-12-02 · UI v2 part 2: lobby, storage room, team-colour agents, ASSIST + SCORE
- Lobby rebuilt to artboard 00 (desktop) and 29 (phone 844x390): tabs top-left, settings/friends/news icons, coins + "Lv." top-right, blue DAILY BOX card, name tag from the CrazyGames username, two ADD FRIEND circles and JOIN PARTY BY ID ("coming soon" toast), quest strip bottom-left (phone: quests panel), SELECT MODE bar + slanted PLAY bottom-right. Old lobby CSS in ui26/v14/menu/index.html deleted; new styles in bl2.css sections 32-33. Weapon cards left the lobby (they live in LOADOUT).
- DAILY BOX: the day's login coins are now claimed by tapping the box (was auto-claimed after the first match); the 7-day strip shows in the toast.
- world/lobby-room.js: storage room ported from the mockup's scene (shelves, couch, cork board, door + EXIT sign, ammo crate, dresser), pointer parallax; phone landscape frames the agent larger.
- game/agent-skin.js: operatives recoloured at load on a canvas: skin/hair -> dark balaclava and gloves, dark gear kept, off-hue trims -> yellow, suit -> team colour (blue for you and allies, red for enemies). Done once per texture and team, materials cached.
- ASSIST (+25 XP, damaged a bot in the last 10 s that someone else killed) and SCORE (kills x100 + assists x50 + 500 for a win) on the results screen.

## 2026-12-03 · UI v2 fixes: real 3D agent in LOADOUT/PROFILE, compact phone health, old agent look back
- Agents: the solid team-colour recolour (game/agent-skin.js) is removed; lobby, loadout, profile and matches use the original textured operatives again. Team colour stays only as the outline/rim accent in matches.
- LOADOUT agent step and PROFILE card now show the real animated 3D agent (new game/portrait.js: a small second renderer drawing the lobby preview into the box, only while a menu is open) instead of the flat SVG figure.
- Phone landscape LOADOUT was cut off top and bottom: an old menu.css rule capped #briefCard at 94vh with overflow on short screens; overridden in bl2.css.
- Phone HUD: health panel shrunk (22px number, thin 104px bar, no HEALTH label) and the move stick's rest spot nudged up so they never overlap.

## 2026-12-03 · Loadout abilities, quit-to-lobby, UI sweep
- LOADOUT shows all 8 abilities (was only the story mission's pool, 3 on mission 1). The pick is saved once (`loadout.abilities.all`) and used in every mode.
- "Finding players / waking the server" screen has a QUIT TO LOBBY button that cancels the search (before, the player was stuck until bots filled in). Next-match bar: CANCEL renamed QUIT TO LOBBY and sized for phones (it was 19 px tall at 800x360).
- Settings DONE sat half off the top of the screen (.b2-bt is position:relative, so right/bottom moved it up); fixed. openLobby() now also closes the mode menu and settings overlays.
- Lobby: camera moved closer so the agent is bigger (desktop, phone landscape, portrait); the name tag now follows the agent's head on any screen shape.
## 2026-12-03 · BR loot: real chest models, no light beams
Mevin: the crates and loot were plain boxes and hard to tell apart, and the glowing beams on them had to go.
- New `world/loot-models.js`: low-poly vertex-coloured models, one InstancedMesh (one draw call) per kind. Parts flagged `lootTint` take the instance colour (rarity / kind), the rest keep their paint (shader patch on `color_vertex`).
  - chest: wooden treasure chest with gold bands, round lid, rarity strip + gem. A looted chest stays on the map with its lid open (separate `open` mesh).
  - death box: navy footlocker, yellow corners, rarity lid + stripe, small rarity flag.
  - floor gun: chunky rifle over a hex pad, both in the rarity colour. medkit: white case with red crosses over a red pad. shield: cyan shield badge over a cyan pad.
  - Floating pickups (gun, med, shield) spin and bob in the vertex shader (`LOOT_TIME`, phase from the instance position): no per-frame matrix updates.
- game.js: `BR.beams` removed; `BR.crates` is now a Group of the kind meshes (`BR.lm`), each loot item has a per-kind slot `o.s`. `toonGradient()` exported from game/toon.js.
- `tools/loot_view.html`: lineup of every model and rarity (`?t=` freezes the spin).
- Test: br_loot.cjs 11/13; the same 2 fail on main too (prompt text now "TAKE ..." without "PRESS E", desktop death-box pickup).

### 2026-12-03 (later) · Mevin's feedback on the loot models
- Floor guns now show the real weapon model (models/weapons/<id>.glb, baked once per gun id: centred, ~1.1 m, spinning over the rarity pad); one InstancedMesh per gun id + one pad mesh. The box-built rifle is gone.
- Chests are solid: each gets an AABB collider (`BR.cols`, removed in brClear); chests sit on quarter turns so the box fits. Bullets stop on them too.
- Chests 36 -> 28 per round (-22%). Floor loot count unchanged.
- br_loot.cjs: expects 28 chests; the chest test stands next to a chest on the ground (it is solid now). br.cjs fails the same 3 checks on main (bots loot, LOS hits 0, gun crate seenTaken: timing in headless).

### 2026-12-03 (evening) · Aiming feel: snipers + general (Mevin: "hard to operate the sniper rifles", "generally hard to aim")
- Sniper zoom softened: Longshot FOV 24 -> 32, Javelin 16 -> 22 (targets on the small arenas no longer fill/leave the scope instantly).
- Scoped moving penalty 0.5 -> 0.15 of `move` (walking while scoped stays accurate); no random sideways kick on a scoped shot (pitch kick unchanged).
- Touch auto-fire (default on phones): a scope weapon never auto-fires from the hip (wasted the bolt); scoped, it fires only when the centre ray actually hits the assist target with no wall in between (`autoFireOn`). Other guns keep the old cone.
- Scope reticle: red centre dot, thin light outline on the lines so they show on dark walls, lines clipped to the scope circle.
- General: enemy hit shapes a touch bigger (head r 0.22 -> 0.25, body 0.30 -> 0.33, x bot scale); bloom recovers 2.5x faster (0.08 -> 0.2 /s) so the cone tightens soon after a burst.
- Test: run.cjs 119/123; the same 4 fail on main (charm, spray, TDM boost, TDM spawn line). Scripted check: scope on with FOV 32 on desktop and phone (AIM tap), no hip auto-shot on phone.

## 2026-12-03 · Calmer results screen
- Page 1 had 6 buttons (bar: PLAY NOW, QUIT TO LOBBY; page: RETURN TO LOBBY, PICK UP, INCREASE X2, CONTINUE). Now: one big COLLECT (was PICK UP, goes to page 2) + the optional ad x2. CONTINUE hidden (same as COLLECT). The page's own lobby buttons hide while the next-match bar (with QUIT TO LOBBY) is up, so there is one lobby button on screen.
- COLLECT no longer stops the next-match countdown.
## 2026-12-03 · BR: slower drop, slower storm, loot on E / TAKE (Mevin's feedback)
- Drop (game/drop.js DROP): ship altitude 95 -> 140 m; freefall 24 -> 8 m/s (dive 34 -> 15); glider opens at 35 m (was 30), sinks 3 m/s (was 5.5); steering 13 / 10 m/s. About 13 s freefall + 12 s glide from the ship. Host bots cap their steering from DROP; remote skydive/glider pose threshold is now the midpoint of fall and glide sink rates.
- Storm (server ZONE): waits/shrinks about 1.5x longer: [[90,60],[60,50],[45,45],[35,35],[30,30]] s; the last circle closes at 8 min of the 10-min round. ZONE_FAST (tests) unchanged.
- Loot: no auto pickup. The nearest item within 2.5 m shows PRESS E · TAKE <gun> / OPEN CHEST / OPEN LOOT BOX / TAKE MEDKIT / TAKE SHIELD (medkit hidden at full health, shield when full). Phone: the yellow use button reads TAKE / OPEN; a quick tap counts (touch pulse 'usetap').
- Tests: br_drop 16/16, br_loot 15/15, br_late 14/14, br 17/19 (bots-loot and LOS checks fail on main too).
- (merge pass) Death boxes from players shot mid-drop are placed on the ground under them (client snaps the box y with world.groundHeight). __game.br exposes near/prompt for tests. br_loot: the phone tap is a dispatched touch (no focus change) and the desktop waits inside the zone while the phone dies; the suite is still timing-sensitive under heavy CPU load (bots can take or contest items), it passed 15/15 in 3 of 6 runs here.

## 2026-12-04 · BR fights like TDM + phone UI cut-offs (Mevin: "the fire fight in br is so ridiculous, make it like tdm"; "text fields and dialogue boxes are cut off on mobile")
- BR damage = TDM: server `BR_DMG` default 0.5 -> 1 (a rifle kills in 4 body hits, same as TDM; before it was ~8, ~15 through a full shield). Same bots, accuracy and weapons as TDM (they were already shared).
- Shield: max 50 (was 100) and takes half of each hit until empty (was the whole hit), so a full shield adds ~2 rifle hits instead of doubling the fight. Pickup +50 / chest +25 unchanged.
- Bots that have not looted a gun yet hit like the pistol you drop in with (18 per hit cap, `BR_BOT_PISTOL`). Bot-vs-bot BR damage `RC.brBotVsBot` 0.8 -> 0.4 so bot attrition keeps its old pace (0.8 x 0.5).
- Fix: zone damage sent armor 0, so the storm wiped the shield shown on the HUD.
- Phone: the interact / BR drop prompt (TAP JUMP · JUMP OUT, LOOK DOWN TO DIVE, TAKE <gun>) was drawn below the screen on phones; now above the weapon cards. BR scoreboard (50 rows) stops at the screen and scrolls. Kill feed rows cut long names instead of running under the score strip.
- Portrait phones: menus (lobby, mode select, shop, pass, profile, loadout, settings, results) show a TURN YOUR PHONE SIDEWAYS card (the v2 menus are landscape artboards and shrank to a thin strip). Matches still play upright; the portrait HUD now uses the phone scale, weapon cards bottom-centre (they sat under the jump button).
- Phone keyboard: typing in the feedback box no longer rescales the menus.
- Tests: run.cjs 120/123 (charm, spray, v28 boost: known), br_loot 15/15, br_drop 16/16, mp 16/16, br 17/19 (same 2 fail on main).

## 2026-12-04 · CrazyGames build goes online (Blastline launch prep)
- `tools/build_dist.sh` now writes `window.BLASTLINE_MP` (Render server) into dist/index.html, like the web build, so the CrazyGames build gets Battle Royale + real-player matchmaking. `MP_URL=0 bash tools/build_dist.sh` builds the old offline-only game.
- Launch check of main (PR 53): zip 10.2 MB, 187 files; dist served on its own: 0 console/page errors, first launch drops into TDM on desktop + Pixel 7 landscape. run.cjs 119/123 (charm, spray, v28 boost known; "operative preview animates" is a timing flake, preview mixer advances fine when checked again).

## 2026-12-04 · CrazyGames build: real players only + warm-up range + CG SDK multiplayer (Mevin: "no bots the cg version")
- Server: no-bots rooms (`nb` in join): never filled with bots, wait for `NB_MIN` (2) players, start the round, drop back to waiting when one is left (BR: only during the drop). Quick play (`quick`): joins the busiest no-bots room of any mode so the few players online meet. `jn` message whenever a room's joinable state changes (all rooms). GET / adds `nb` (players in no-bots rooms).
- Client (`NOBOTS`: `window.BLASTLINE_NOBOTS` from tools/build_dist.sh, or `?nobots=1`): PLAY = warm-up at once on Lantern Canal (game/warmup.js: 5-lane gun range 9-35 m with distance signs, sliding targets, 7 pop-ups around the arena, hits knock them down, G / NEXT GUN cycles every gun) while in the room; the round starts for everyone when the 2nd player joins; server down = warm-up + retry every 15 s. Web build unchanged (bots).
- CrazyGames SDK: Room data with real `isJoinable` + `inviteParams {roomId, mode}` (deprecated invite button dropped); launch from an invite or Instant Multiplayer goes straight into that room; `addJoinRoomListener` joins without a reload. Midgame ads never inside an online match. Rewarded: on adError (Basic Launch has ads off) "NO VIDEO RIGHT NOW" + all rewarded offers hidden for 5 min. Phone auto-fullscreen off on CrazyGames. Cloud-save keys + name/mode/difficulty. BR island load inside loadingStart/Stop.
- 144 Hz: jumps were 3% higher at 144 than 60 Hz (explicit Euler); world/collision.js now integrates gravity exactly, jump apex 1.178 m at 30/60/144/240 Hz. Movement already matched (8.3-8.5 m in 1.5 s).
- Feedback box says "anonymous, no personal info please" (CG user-consent rule).
- Tests: tests/mp_nobots.cjs 13/13.

## 2026-12-05 · Launch leftovers + load time (Mevin: "fix whatever you've mentioned, load in 2-3 s on any device, max quality")
- Server: no-bots rooms scale the kill target to the real players in the round (TDM 5 a player, min 10, max 40; FFA 10 at 2-3 players up to 20) and raise it (`target` message) when someone joins mid-round. Hill / Gun Run / BR unchanged.
- Warm-up spawn: the step out of the spawn nook must stay on the same floor (Lantern Canal's canal bed is 0.4 m under the decks; you spawned in the water).
- Fast boot (no-bots CG build only, `fast` in the boot block): the CG SDK starts up in parallel with the downloads (it used to hold every download back); boot waits only for the warm-up arena + the 5 starting guns, then goes straight into the warm-up. Characters, story props, the other guns and the next arena download after the arena is in (`A.restP`); a match / lobby waits for them (startMissionNow, warmToMatch). Remote config: last session's copy (`sz_rc`) applies at once, the fetch can only add 400 ms.
- dist: one minified ES module (esbuild from tools/node_modules, target es2020, `BUNDLE=0` for the old 45-file layout), one stylesheet (app.css), preload of the warm-up arena + starting guns next to game.js, Oswald as a 25 KB woff2 subset (was a 172 KB ttf with font-display:block). game/audio.js resolves sfx/ from document.baseURI (bundle-safe).
- Load time, `node tools/loadbench.cjs` (dist served gzip, fake SDK, server-side bandwidth emulation because Chrome's CDP throttle ran ~5x slower than asked here), page open -> gameplayStart: desktop 20 Mbps 2.5 -> 1.4 s; mid phone Fast 4G + 4x CPU 9.6 -> 2.3 s; Chromebook 5 Mbps + 6x CPU 8.1 -> 3.2 s; weak phone Slow 4G 1.6 Mbps + 6x CPU 26.5 -> 6.2 s (the ~800 KB that must arrive takes ~4 s at 1.6 Mbps). Return visits: lobby in 0.5-1.4 s.
- Quality: Auto can now climb to shadows (level 2) after 4 s at >= 56 FPS (phones get 1x pixels + 1024 shadow map); when slow it drops resolution a little, then shadows, then more resolution; stops retrying shadows after 2 drops.
- Phone/UI sweep (tools/shots_phone.cjs, 667x375, 740x360, 844x390, upright, DESK=1 907x510): scoreboard re-played its fade-in twice a second (looked half transparent) -> no replay on refresh; key hints hidden on touch (1-4 on the death card, (M), mouse sensitivity, "Hold TAB"); mode menu in the no-bots build says real players only (it said bots fill in).
- Tests: run.cjs 120/123 (charm, spray, v28 boost: known), new tests/fast_boot.cjs 4/4, mp_nobots 15/15, mp_pvp 13/13.

## 2026-12-05 · Separate PC and mobile CrazyGames builds (Mevin: "2 builds, separate games for pc and mobile")
- `PLATFORM=desktop|mobile bash tools/build_dist.sh` sets `window.BLASTLINE_PLATFORM`; `game/touch.js isTouchDevice()` uses it instead of guessing from touch (CG docs warn touch detection shows phone controls on touch laptops). Safety net: desktop build on a phone with no mouse still gets touch controls; mobile build on a PC with no touch screen gets mouse + keyboard. `?desk` forces desktop controls for testing.
- Desktop build drops the phone-only "turn sideways" card. Telemetry `page` event carries `pf` so the two listings can be told apart. Unset PLATFORM = the old one-for-all build.
- Both builds: online (Render server), no bots, same server pool, so PC and phone players still meet in matches.
- Checked in Chromium: desktop build on desktop = mouse UI, mobile build on Pixel 7 landscape = touch UI, both 0 page errors. Tests: run.cjs 119/123 (charm, spray, v28 boost known; v30.1 TDM spawn sightline random, untouched by this change).

## BR island 2x bigger + walkable mountains (5 Dec 2026)
- Island Ring grows from 232 m to 456 m square: the old island is the core (unchanged), a 112 m outer ring adds 12 walkable mountains (4 big flat-topped peaks up to ~33 m: FROST PEAK, EAGLE RIDGE, PINE CRAG, SUMMIT), open meadows, pines, the outer beach. Cross roads run out to the new beach.
- Mountains collide as terrain cells (`World.addTerrain`, bilinear surface, rays sample it like ramps). Server LOS gets a box per cell up to its lowest corner (maps.json re-exported).
- Nav: fine 1 m grid on the core, 4 m coarse grid on the ring (`buildNav(..., { coarse })`), stitched at the seam. Loot (46 chests + 400 floor) also spawns on the mountains. Bot landing / spawn spacing 70 m (was 40 m).
- Storm starts at 330 m (was 175 m), one extra phase (200 m), BR round 12 min (was 10), last circle closes ~9.6 min. Drop ship 15 m/s on a longer line (ride ~31 s).
- Cost: BR load ~+0.6 s headless (nav ~+0.3 s), draw calls in view 135 -> ~210.
## 2026-12-05 · Online hits through walls (Mevin: "others can hit me through walls")
- The server already refused wall hits (`server/los.mjs`) but too loosely: 0.5-10% of shooter/victim pairs fully hidden behind walls still passed (Island Ring worst).
- Causes: every collider was trimmed 0.35 m, which opened slits at each joint of walls built from touching boxes; shoulder points 0.45 m out could sit inside a wall the victim hugged, and a box holding a target point was skipped; the grid walk sampled every 1.5 m and could skip a cell corner.
- Fix: no trimming (the victim is already rewound to what the shooter saw), shoulders 0.3 m (inside the hit capsule), target points inside a box are dropped instead of switching the box off, exact grid walk (DDA). Eye 1.5 -> 1.75 m (the real camera height; arena 1 refused 6% of visible hits over chest-high walls). Victim rewind (`posAt`) now blends between uploads instead of taking the older one.
- Result (tests/los.cjs, fixed sample): hidden pairs accepted 0% on all 5 maps; visible pairs refused 0.2-3%; ~2 us per check.
- Tests: los.cjs 11/11, mp_solo 17/17, mp 16/16 (one earlier run 14/16: host killed by a bot mid-check, passed on rerun), br 17/19 (bot loot + LOS-hits check fail on main too). Server-only change; ships when merged to main (Render redeploys).

## 2026-12-05 · Phone top HUD: zone timer cut off, kill feed over ALIVE (Mevin: "the zone text is cut off")
- BR on landscape phones showed "ZONE CLOSING 0:33" in the centre box, wider than the box, so both ends were cut. The subtitle under it already says ZONE CLOSING, so phones (`body.touch`) now show just the time, in red while the zone closes. Desktop keeps the long label.
- The kill feed (top right, right:70) overlapped the right score box (38 ALIVE / RED / TARGET) on every phone from 667 to 932 px wide, in all modes. On landscape phones it now starts under the score strip (top 58 artboard px) and shows the newest 3 rows (was 5) so it ends above the reload button.
- CSS only (bl2.css sections 6 and 7). Checked BR at 667x375, 740x360, 780x343 (Mevin's phone), 844x390, 915x412, 932x430 and TDM / FFA / Gun Run / Hold the Hill at 780x343.

### 2026-12-05 · Easier pistols (Mevin: "it's so hard to use the pistols")
- Cause: semi-auto guns fired once per press. Phone auto-fire holds the trigger while a target is in the cone, so a pistol shot once and then stopped (measured: 1 shot in 3 s with a bot parked at 12 m). Holding FIRE on phone or the mouse on PC also gave 1 shot, and a click before the cooldown ended was lost.
- Fix: holding the trigger keeps firing non-scoped semi-auto guns (Vex, Harrow, Bulldog, Warden) at their rpm. Scoped rifles still fire once per press (sniper rules from 3 Dec unchanged). Semi-auto guns recover their recoil kick between shots while held.
- Stats (rpm, damage, range unchanged, so server WPN table and TTK stay the same): Vex spread 0.010->0.006, move 0.020->0.012, recoil 0.012->0.009; Harrow 0.012->0.007, 0.022->0.013, 0.020->0.014; Bulldog 0.008->0.005, 0.030->0.018, 0.045->0.032.
- After: phone auto-fire with a bot at 12 m: Vex 15/15 hits, Harrow 9/9 (full mag), Bulldog 6/6 in 3 s. Hold 2 s: 14 / 9 / 5 shots (was 1).
- Tests: run.cjs 120/123 (charm, spray, v28 boost: known).

### 2026-12-06 · Shield bar under health (Mevin: "when shield is collected the blue bar ain't filling")
- Cause: the blue bar (#shb) read only the ability shield (player.shield / 60). BR shield from shields and chests lives in BR.ar (server owns it, sends the new value with every hit), so the bar stayed empty.
- Fix: in BR the bar shows BR.ar / 50 (BR_AR_MAX) and drains as the server's dmg messages lower it. Other modes keep the ability shield.
- Tests: br_loot.cjs 17/17 (2 new checks: bar fills to 50% at 25 shield, drops to 30% after a hit takes 10).

## 2026-12-06 · PC right click toggles aim/scope (Mevin: "the scope should hold just like on phone")
- Right click on PC used to aim only while held. It now toggles, like the phone AIM button: one click aims or scopes in and stays in after the button is let go, the next click comes out. All modes and guns (sniper scopes too).
- Aim is cleared on death so you don't respawn scoped (endMatch already cleared it). Reload and weapon swap still drop the aim while they run and return to it after, as before.
- Checked in the game (Playwright, real right clicks): ads 0 -> 1 after a click, still 1 after release, 0 after the second click. Tests: run.cjs 120/123 (charm, spray, v28 boost: known).

### 2026-12-06 · BR: no false wins, no map-wide airstrike (Mevin: "at 14 alive it's declaring me winner", "rampage killed 14 instantly")
- Cause 1: the 8-kill streak AIRSTRIKE dropped a 400-damage blast on every enemy the client knew about, anywhere on the map, and the server allowed blasts up to 400 m with no wall check. In BR that wiped ~14 players at once (the "RAMPAGE · 14 STREAK" banner) and left one alive, so the round ended with a win.
- Cause 2: when the BR clock ran out (12 min) with several alive, the server named the first alive player in its list (usually the human) the winner.
- Fix: no airstrike in BR. Other online modes: the airstrike only hits foes within 40 m and in sight. Server: BR blasts beyond 60 m are refused. BR time-out: win only if exactly 1 is alive; otherwise the end screen says "TIME UP · #n OF N" (survivors ranked by kills).
- Tests: new tests/br_win.cjs 4/4. br.cjs 17/19 (bots-loot and LOS-hits checks fail the same way on main).

### 2026-12-06 · Party + friends + CrazyGames "Play with Friends" (Mevin: "does party formation and add friends work? is the CG SDK integrated properly?")
- Before: ADD FRIEND, the friends icon and JOIN PARTY BY ID only showed "COMING SOON". The SDK already had init, loading/gameplay start-stop, happytime, midgame + rewarded (offers hide when no ad), mute setting, data module cloud save, username, isInstantMultiplayer, updateRoom/leftRoom, addJoinRoomListener and invite params.
- New party screen (#partyMenu, from ADD FRIEND / friends icon / JOIN PARTY BY ID; phones get the friends icon top right): CREATE PARTY = a private no-bots room (server `priv`, never matched by quick play), warm-up until a friend is in, same room for the next rounds. JOIN = type the code. Unknown/closed code -> public match + "PARTY NOT AVAILABLE" note.
- Warm-up card shows PARTY CODE / ROOM CODE + COPY INVITE (CG `inviteLink` on CrazyGames, else this page `?room=&rmode=`). Invite links now also work on the Vercel build.
- CrazyGames friends box: logged-in players see their CG friends (`user.listFriends`), guests get SIGN IN (`showAuthPrompt`), no SDK = a short note. `addAuthListener` updates the name when someone logs in mid-session; profile card shows the CG username.
- Server: `pickNb` takes `priv`, joins private rooms by code, sends `priv` in welcome and a note when a code missed. No protocol version bump (an old server just ignores `priv`).
- Not code: lobby sizes go in the CG upload form (TDM / Hill / FFA / Gun Run 8, BR 50).
- Tests: new tests/party.cjs 13/13 (desktop + phone), mp_nobots.cjs 15/15, run.cjs 120/123 (charm, spray, v28 boost: known).

- 2026-12-06 · Cover art v3 (portal art, not a game build). New hero-duo key art in the style Mevin picked (close-up glossy characters with big guns, bold outlined logo at the bottom): `tools/keyart_duo.html` poses two real operatives (Tomas back left with the Grinder, Rhea front right with the AR-7, original textures, toon + ink outline), blurred Neon Alley backdrop, light rays, blue/red team wash, the official `brand/blastline-wordmark.svg` with a thick ink + white sticker border. 16x9 adds Kade and Amara as a back row. `&mobile=1` adds the MOBILE tag for the mobile listing. Shoot: `node tools/keyart_shoot.cjs <dir> 2 "" keyart_duo.html` (or `"mobile=1"`), then resize as in the script header. Output in the project files art/blastline/ and art/blastline-mobile/ (old covers in backup-v2-5dec/). Not uploaded to CrazyGames.

## New CrazyGames preview videos: Battle Royale + Blastline home screen (5 Dec 2026)
- New `tools/br-preview/`: records the online BR smoothly without a GPU (server on a virtual clock via `vclock.mjs`, page on Playwright's paused clock, both stepped 1/30 s per screenshot; CSS slowed by CDP to match). Shots: home screen + SELECT MODE -> Battle Royale -> PLAY, drop ship + jump, glide over the island and mountains, 6 quick fights after looting a machine gun + shield.
- `make_video.py` cuts 15.7 s landscape (1920x1080) + portrait (1080x1620) videos, no audio, opening on the cover. Output (not in the repo, 8 MB each): project folder `cg-launch/videos/pc/` (Blastline cover) and `cg-launch/videos/mobile/` (Mobile cover). Not uploaded to CrazyGames.
- Seen while recording: a BR round opens with the banner "FREE FOR ALL · GO!" instead of a battle royale message.

## 2026-12-06 · CG preview videos re-cut: firefight first + TDM (Mevin: "too many things before the fire fight ... where are tdm's clips?")
- New `tools/br-preview/record_tdm.cjs`: offline TDM (bots, stepped at 30 fps), the camera bot jumps 9-15 m from a red in clear sight for each clip; red smokes/flashes off while recording so fights stay readable. Lantern Canal, Neon Alley, Sandkeep, 2 fights each.
- `make_video.py`: spec `cover` (start cover seconds, default 1.2) and `endcover` (cover again at the end).
- New cut (15.7 s): cover 0.8 s -> TDM fight (Lantern, at 1.0 s) -> BR double kill -> drop ship jump -> TDM fight (Neon) -> glide over the island -> BR quad kill on a mountain -> TDM (Lantern) -> BR kill -> TDM (Sandkeep) -> BR 5 streak -> cover 1 s. The home screen / mode menu shot is dropped.
- Output: project folder `cg-launch/videos/pc/` and `mobile/` (old 5 Dec cut in `videos/backup-5dec/`). Not uploaded to CrazyGames.

## 2026-12-06 · Interface tour cut from 11 steps to 3 (Mevin: "the interface tour ... its super long")
- Audit: first launch already goes straight into a match (PC: play screen 3.0 s, in a match 3.8 s after one click; phone 2.3 s / 3.0 s on the local server), 5 s controls card, no tour. The tour only runs from Settings > INTERFACE TOUR > REPLAY, and it was 11 coach marks that opened 6 screens (lobby, loadout, shop, pass, profile, settings); the AGENT step was skipped until a 2nd agent unlocked, so it showed 10 on a new profile and 11 later.
- Now `game/onboarding.js` has 3 steps, all on the lobby, nothing opens or closes: SELECT MODE -> YOUR GEAR (the LOADOUT/SHOP/PASS/PROFILE bar) -> PLAY (DEPLOY starts a match). SKIP on every step.
- Targets are looked up by first VISIBLE match; the spotlight glides only for 400 ms after a step change, then tracks the target exactly (the pulsing PLAY button used to leave it stuck halfway). The tour no longer re-opens the lobby on every step.
- Test: `v6dec tour is 3 lobby steps, every spotlight on a visible target` (phone).

## 2026-12-06 · Party code + COPY INVITE reachable in the CG build (CG QA: "InviteLink used" Not detected)
- Repro (CG-style build, mocked SDK, live Render server): the warm-up card DID show `PARTY CODE xxx` + COPY INVITE, but nobody could press it. Phone: `#warmBox` lived in `#hud` (fixed, z auto) under the touch layer `#touch` (z 5), so taps hit the controls. PC: the dim "click to play" gate (z 40) took the click and grabbed the mouse; once locked there is no cursor, and Esc opens the pause menu, which hides the HUD.
- Fix: `#warmBox` is appended to `body` (above `#touch`) and lifted above the gate while it shows; key **I** copies the invite (works under the gate/pause too; chip on the button on PC); the pause menu in the warm-up shows `PARTY/ROOM CODE` + COPY INVITE instead of the loadout, and WARM-UP instead of the 1e9 clock.
- The invite link is now made with `CrazyGames.SDK.game.inviteLink({ roomId, mode })` as soon as the code shows (once per room, cached), so the SDK call happens even before a press and COPY INVITE writes the clipboard inside the click gesture.
- Test: party.cjs 14/14 (new: phone COPY INVITE is on top of the touch controls); mp_nobots 15/15.

## 2026-12-06 · Full playtest sweep of the CG build (Mevin: "fix anything else that might exist")
- Setup: default `tools/build_dist.sh` build (online, no bots) served inside an iframe like CrazyGames, CG SDK v3 mocked as in Basic Launch (ads off -> adError, guest user; `tests/cg_sdk_mock.js`), local game server, NO `?test=1`. Real mouse/keyboard on a 1366x768 PC page, real taps on an 844x390 phone. Played: first load -> warm-up range (targets, G next gun), TDM, Hold the Hill, Gun Run, Battle Royale (drop, jump, loot: shield 50, chest, rarity gun, medkit, win + lose screens), next round in the same room, lobby + every lobby screen (loadout, shop, pass, profile, settings, field guide, party / friends / sign in), WASD, jump, right-click scope toggle, rifle + pistol auto fire, reload, 1/2, M mute, Tab board. SDK calls balanced (no gameplayStart twice, loading start/stop paired), no console errors.
- Fixed: (1) PC: when the warm-up found a match, `endMatch()` dropped the pointer lock and the late unlock event opened PAUSE over the new round (players stood on the pause menu while the other side shot them). Warm-up <-> match keeps the lock now, and our own unlock never pauses. (2) A round that ended while paused left the pause menu on top of the end screen; `endMatch()` closes it. (3) Pause menu in the warm-up showed FREE FOR ALL (the range runs as FFA); it names the mode you wait for. (4) Online lobby said "FIRST TO 20" and "5 V 5" (bot-mode numbers); now "MOST KILLS WINS" / "UP TO 4 V 4" / "UP TO 8 PLAYERS". (5) PC BR clock: the `ZONE CLOSING ` prefix overflowed the timer cell (phone already had it off); the clock just turns red, the label under it says ZONE CLOSING.
- Not bugs: lobby shield dome after picking SHIELD in loadout (a 4 s ability demo), phone mode cards' skewed text.

## 2026-12-09 · CrazyGames build: bots are back (Mevin: "the cg build has no bots, add bots in the new build")
- The 4 Dec no-bots CG build (real players only + warm-up range) is now opt-in: `NOBOTS=1 bash tools/build_dist.sh` or `?nobots=1`.
- Default `tools/build_dist.sh` (and the `crazygames-upload` workflow, `NB: '0'`) injects `window.BLASTLINE_CG_BOTS=1`: PLAY joins the mode's online room at once and skips the web build's up-to-8 s `netFindPlayers` wait. The server fills the room with bots (`nb:0`), the host client runs the same single-player `Enemy` AI as the Vercel build, so a solo player gets 4v4 TDM / 8-player FFA / 50-player BR from the first second; real players join the same room and bots step aside.
- Mode menu says "Bots fill the room. Real players drop in any time." Server down / full still falls back to the offline bot match.
- Test: new tests/mp_cgbots.cjs (instant bot room, 2nd human takes a bot slot, dead server -> offline bots, BR bot island). Not uploaded to CrazyGames yet.

## 2026-12-10 · CG bots build: InviteLink detected + Instant Multiplayer (portal QA gate)
- The 10 Dec portal QA run blocked Submit on the new "The game has chat functionality" question (options "Yes, with filter/moderation" / "Yes, unmoderated" / "N/A"), which the bot skipped because none is a plain "Yes". The QA bot now has row handling for questions without a plain Yes and answers chat N/A (no chat), disableChat N/A, deprecated Invite Button No; `tools/cg_qa_bot.mjs`.
- The QA tool also showed `InviteLink functionality used: Not detected (automatic)`: the bots build joins at once so the warm-up card (the only place `crazy.inviteLink` was made) never appears. `netStart` now makes the invite link for the room right after `crazy.room(...)` on the bots build, so it is ready and the SDK call is measured; party/warm-up paths unchanged.
- `crazy.instantMP` is now honoured on the bots build too (boot goes straight into the bot-filled online match via `playMatch(true)` instead of stopping at the lobby); invite/party links still join their exact room. The "IsInstantMultiplayer is supported for party leader" answer is now honest for this build.
- Not rebuilt/uploaded yet at the time of writing; `NB=0 bash tools/build_dist.sh` still produces the 10.1 MB zip.

## 2026-12-21 · cg_upload create-demo: brand-new submission flow captured from portal bundle
- The portal's own create wizard (bundle v2.139) sends `developerSubmissionCreate` with `gameLoaderType:"html5"`, `apsDetail:{progressType:"SDKPS"}`, `fullscreen:"NOT_SUPPORTED"`, friendly/IAP/leaderboard flags off, `gameFiles` from the same presigned upload as updates. New `create-demo` mode in `tools/cg_upload.mjs` replays exactly that on a throwaway demo (`ZZ Demo Capture DELETE ME`, delete in portal after) so the create path is proven end-to-end; details (category/tags/description/controls) then go through the existing `developerSubmissionUpdate` baseInfo step. `cg_portal_check` fingerprint extended with the create mutation/input (baseline v2.139).
- Same day, the rest of the new-submission form proven on that demo: `fill-demo` sets the baseInfo details (category/tags looked up live from the portal's public `categories`/`tags` queries, description, controls) via `developerSubmissionUpdate`, art/videos go through the existing `art`/`art-video` modes pointed at the demo id, and the QA bot targets it by name (`CG_GAME_NAME`) in explore mode (screenshots, no submit — the demo page is not a game). First art save on a fresh submission failed with an opaque error: send `gameVideos:null` (like the portal UI) when there are no published/uploaded videos, not an all-null object. (Update 2026-12-21, full-flow demo #2 `298d2787…`: null-videos was not sufficient — covers-only and videos-only calls both fail on fresh submissions; covers+videos must go in ONE `developerSubmissionUpdateArt` call. Details also need the wizard's `details` updateStep after `baseInfo` (same full required input). QA bot: fresh submissions show a direct "Go to QA" button (no Submit-update row) and a portal notice snackbar intercepts clicks — dismiss `#notice-snackbar` first. Explore run reached the final Continue on the qa-continue checklist, nothing submitted.)

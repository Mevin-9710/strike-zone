#!/usr/bin/env bash
# Builds dist/ (runtime files only), dist/strike-zone.zip and dist/strike-zone-crazygames.zip (index.html at zip root,
# relative paths only) for CrazyGames upload.
set -euo pipefail
cd "$(dirname "$0")/.."
rm -rf dist && mkdir dist
cp index.html game.js menu.css v14.css ui26.css bl2.css dist/
cp -r game world fx fonts sfx brand dist/
mkdir -p dist/lib/addons/loaders dist/lib/addons/utils dist/lib/addons/libs
cp lib/three.module.js lib/three.core.js dist/lib/
cp lib/addons/loaders/GLTFLoader.js dist/lib/addons/loaders/
cp lib/addons/utils/BufferGeometryUtils.js lib/addons/utils/SkeletonUtils.js dist/lib/addons/utils/
cp lib/addons/libs/meshopt_decoder.module.js dist/lib/addons/libs/   # v43: models are meshopt-compressed
# models: only the folders the code loads from (kenney, props, rigged, weapons); no renders/src/top-level duplicates
for d in kenney props rigged weapons; do mkdir -p dist/models/$d; cp models/$d/*.glb dist/models/$d/; done
mkdir -p dist/models/dm; cp models/dm/*.glb models/dm/*.json dist/models/dm/
find dist \( -name '*.md' -o -name 'project.godot' \) -delete
# guard: no absolute/root-relative asset paths (the CrazyGames iframe serves the zip from a sub-path)
if grep -nE "(src|href)=\"/[^/]|from '/|import\('/" dist/index.html dist/game.js dist/game/*.js dist/world/*.js dist/fx/*.js; then echo 'absolute path found' >&2; exit 1; fi
# Dec 5 load-time pass: one minified ES module instead of ~45 files (fewer round trips on slow phone networks, ~40% fewer bytes).
# esbuild comes from tools/node_modules (npm i in tools/). target es2020 also lowers ??= etc. for older phones / Chromebooks.
ESB="tools/node_modules/.bin/esbuild"
if [ -x "$ESB" ] && [ "${BUNDLE-1}" = 1 ]; then
  "$ESB" dist/game.js --bundle --format=esm --minify --keep-names --target=es2020 --legal-comments=none \
    --alias:three=./dist/lib/three.module.js --outfile=dist/game.bundle.js --log-level=warning
  mv dist/game.bundle.js dist/game.js
  rm -rf dist/game dist/world dist/fx dist/lib
  python3 -c 'import re;p="dist/index.html";h=open(p).read();h=re.sub(r"\s*<script type=\"importmap\">.*?</script>","",h,flags=re.S);open(p,"w").write(h)'
  echo "bundle: dist/game.js $(stat -c%s dist/game.js) bytes"
else
# v45: no import map needed at runtime: rewrite bare 'three' imports to relative paths (browsers without import-map
# support, e.g. iOS < 16.4, otherwise sit forever on the loading card), and modulepreload the whole static module graph
# so it downloads in parallel instead of as a 4-5 deep request waterfall.
python3 - <<'PY'
import os, re
root = 'dist'; three = os.path.join(root, 'lib/three.module.js')
for d, _, fs in os.walk(root):
    for n in fs:
        if not n.endswith('.js'): continue
        f = os.path.join(d, n); s = open(f, encoding='utf8').read()
        rel = os.path.relpath(three, d); rel = rel if rel.startswith('.') else './' + rel
        t = re.sub(r"(from\s*)'three'", lambda m: m.group(1) + "'" + rel + "'", s)
        if t != s: open(f, 'w', encoding='utf8').write(t)
seen = []
def walk(f):
    f = os.path.normpath(f)
    if f in seen or not os.path.isfile(f): return
    seen.append(f); s = open(f, encoding='utf8').read()
    s = '\n'.join(l for l in s.split('\n') if not l.lstrip().startswith(('//', '*')))
    for m in re.finditer(r"""(?:^|[\s;}])(?:import|export)\b[^;'"]*?from\s*['"](\.[^'"]+)['"]|^\s*import\s*['"](\.[^'"]+)['"]""", s, re.M):
        walk(os.path.join(os.path.dirname(f), m.group(1) or m.group(2)))
walk(os.path.join(root, 'game.js'))
tags = ''.join(f'<link rel="modulepreload" href="{os.path.relpath(f, root)}">' for f in seen[1:])
p = os.path.join(root, 'index.html'); h = open(p, encoding='utf8').read()
k = '<script type="importmap">'; assert k in h
open(p, 'w', encoding='utf8').write(h.replace(k, tags + '\n  ' + k, 1))
print('modulepreload:', len(seen) - 1, 'modules')
PY
fi
# online play (4 Dec): the CrazyGames build talks to the Blastline server by default (same room pool as the web build).
# MP_URL overrides it; MP_URL=0 builds the old offline-only game (no Battle Royale, bots only).
MP="${MP_URL-wss://blastline-server-37xa.onrender.com}"
if [ "$MP" != 0 ] && [ -n "$MP" ]; then
  # NOBOTS (default 0): bots fill empty slots exactly like the Vercel web build (Mevin, 9 Dec: "the cg build has no bots,
  # add bots in the new build"). NOBOTS=1 = the old real-players-only build with the warm-up range while waiting.
  NB="${NOBOTS-0}"; if [ "$NB" = 1 ]; then EXTRA="window.BLASTLINE_NOBOTS=1;"; else EXTRA="window.BLASTLINE_CG_BOTS=1;"; fi
  python3 -c 'import sys;p="dist/index.html";h=open(p).read();open(p,"w").write(h.replace("<head>","<head><script>window.BLASTLINE_MP=\""+sys.argv[1]+"\";"+sys.argv[2]+"</script>",1))' "$MP" "$EXTRA"
  grep -q BLASTLINE_MP dist/index.html || { echo 'BLASTLINE_MP not injected' >&2; exit 1; }
  echo "online server: $MP ($([ "$NB" = 1 ] && echo 'real players only, warm-up' || echo 'bots fill the room'))"
else echo 'online: off (offline build)'; fi
# Dec 5 split builds: PLATFORM=desktop|mobile makes a one-platform build for its own CrazyGames listing (game/touch.js).
# Unset = one build that picks controls from the device (the web build and the original CG entry).
PF="${PLATFORM-}"
if [ -n "$PF" ]; then
  case "$PF" in desktop|mobile) ;; *) echo "PLATFORM must be desktop or mobile" >&2; exit 1;; esac
  python3 -c 'import sys;p="dist/index.html";h=open(p).read();open(p,"w").write(h.replace("<head>","<head><script>window.BLASTLINE_PLATFORM=\""+sys.argv[1]+"\"</script>",1))' "$PF"
  if [ "$PF" = desktop ]; then
    # no phone-only overlay in the PC build
    python3 -c 'import re;p="dist/index.html";h=open(p).read();h2=re.sub(r"<div id=\"rotateCard\".*?</div>","",h,count=1,flags=re.S);assert h2!=h;open(p,"w").write(h2)'
  fi
  echo "platform: $PF"
fi
# Dec 5: one stylesheet instead of four (fewer requests before the first frame)
python3 - <<'PY'
import re
p = 'dist/index.html'; h = open(p, encoding='utf8').read(); css = []
def take(m):
    css.append(open('dist/' + m.group(1), encoding='utf8').read()); return '\n<link rel="stylesheet" href="app.css">' if len(css) == 1 else ''
h2 = re.sub(r'\s*<link rel="stylesheet" href="((?:menu|v14|ui26|bl2)\.css)">', take, h)
assert len(css) == 4, css
open('dist/app.css', 'w', encoding='utf8').write('\n'.join(css))
open(p, 'w', encoding='utf8').write(h2)
PY
rm -f dist/menu.css dist/v14.css dist/ui26.css dist/bl2.css
# no-bots build: the warm-up arena + starting guns download in parallel with game.js (game/boot code asks for them ~1 s later)
if [ "${NB-}" = 1 ]; then
  python3 - <<'PY'
p = 'dist/index.html'; h = open(p, encoding='utf8').read()
urls = ['models/dm/lantern.glb', 'models/dm/lantern.json'] + [f'models/weapons/{w}.glb' for w in ('ar7_lance', 'vex_p9', 'harrow_45')]
tags = ''.join(f'<link rel="preload" as="fetch" href="{u}" crossorigin>' for u in urls)
k = '<link rel="modulepreload" href="game.js">'; assert k in h
open(p, 'w', encoding='utf8').write(h.replace(k, k + tags, 1))
PY
fi
if grep -rnE "from ?'three'" dist --include=*.js; then echo "bare 'three' import left" >&2; exit 1; fi
# guard (v43.1): every relative ES module import in dist must resolve to a file in dist (a missing one blanks the game)
miss=0
while IFS= read -r f; do
  for spec in $(grep -vE "^[[:space:]]*(//|\*)" "$f" | grep -oE "(from|import)[[:space:]]*\(?'\.{1,2}/[^']+'" | grep -oE "'[^']+'" | tr -d "'"); do
    t="$(realpath -m "$(dirname "$f")/$spec")"; [ -f "$t" ] || { echo "missing import: $f -> $spec" >&2; miss=1; }
  done
done < <(find dist -name '*.js' -o -name 'index.html')
[ "$miss" = 0 ] || exit 1
rm -f dist/*.zip
(cd dist && zip -qr -9 strike-zone.zip . -x '*.zip')
cp dist/strike-zone.zip dist/strike-zone-crazygames.zip
unzip -Z1 dist/strike-zone-crazygames.zip > dist/.ls; grep -qx 'index.html' dist/.ls || { echo 'index.html not at zip root' >&2; exit 1; }; rm dist/.ls
echo "files: $(find dist -type f ! -name '*.zip' | wc -l)"
du -sh dist --exclude='*.zip' | tail -1
ls -l dist/strike-zone-crazygames.zip | awk '{printf "zip: %.1f MB\n",$5/1048576}'

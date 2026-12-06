# Cut the Blastline CG preview video from frame-folder clips (2560x1440 @30) + a cover.
# usage: python3 make_video.py spec.json   spec: {"cover16":..,"cover23":..,"out":dir,"clips":[{"dir":..,"start":s,"dur":s,"px":"expr or number (portrait crop x, 0..1600)"}]}
import json, subprocess, sys, os
S = json.load(open(sys.argv[1])); FADE0, FADE = 0.4, 0.25; COVER = S.get('cover', 1.2); END = S.get('endcover', 0)   # seconds of cover at the start / the end
def build(o):
    W, H = (1920, 1080) if o == 'landscape' else (1080, 1620)
    cover = S['cover16'] if o == 'landscape' else S['cover23']
    inp = ['-loop', '1', '-t', str(COVER + 0.2), '-framerate', '30', '-i', cover]
    fc = [f"[0:v]scale={W}:{H}:flags=lanczos,setsar=1,fps=30,format=yuv420p[c0]"]
    for i, c in enumerate(S['clips'], 1):
        inp += ['-framerate', '30', '-start_number', str(round(c['start'] * 30)), '-i', os.path.join(c['dir'], '%05d.jpg')]
        if o == 'landscape': vf = f"scale={W}:{H}:flags=lanczos"
        else: vf = f"crop=960:1440:'{c.get('px', 800)}':0,scale={W}:{H}:flags=lanczos"
        fc.append(f"[{i}:v]trim=duration={c['dur']},setpts=PTS-STARTPTS,{vf},setsar=1,fps=30,format=yuv420p[c{i}]")
    n = len(S['clips'])
    if END:
        inp += ['-loop', '1', '-t', str(END + 0.2), '-framerate', '30', '-i', cover]
        fc.append(f"[{n + 1}:v]scale={W}:{H}:flags=lanczos,setsar=1,fps=30,trim=duration={END},format=yuv420p[c{n + 1}]")
        S['clips'] = S['clips'] + [{'dur': END}]
    last, off = 'c0', COVER
    fc.append(f"[c0][c1]xfade=transition=fade:duration={FADE0}:offset={off}[x1]"); last = 'x1'; off += S['clips'][0]['dur'] - FADE
    for i in range(2, len(S['clips']) + 1):
        fc.append(f"[{last}][c{i}]xfade=transition=fadewhite:duration={FADE}:offset={off:.3f}[x{i}]"); last = f'x{i}'; off += S['clips'][i - 1]['dur'] - FADE
    if END: S['clips'].pop()
    out = os.path.join(S['out'], f'video_{o}.mp4')
    subprocess.run(['ffmpeg', '-y', '-v', 'error', *inp, '-filter_complex', ';'.join(fc), '-map', f'[{last}]', '-an', '-c:v', 'libx264', '-preset', 'slow', '-crf', '18', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-r', '30', out], check=True)
    print(o, subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration,size:stream=width,height', '-of', 'csv=p=0', out], capture_output=True, text=True).stdout.split())
os.makedirs(S['out'], exist_ok=True)
for o in sys.argv[2:] or ['landscape', 'portrait']: build(o)

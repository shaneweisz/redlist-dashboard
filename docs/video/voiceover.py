# Voice-over for v3: one Kokoro clip per caption, placed at the caption's start time.
import re, sys, subprocess, soundfile as sf
from kokoro_onnx import Kokoro
out, tts, voice = sys.argv[1], sys.argv[2], (sys.argv[3] if len(sys.argv) > 3 else 'bm_george')
cues = []
for blk in open(f'{out}/dash-for-life-v4.vtt').read().split('\n\n')[1:]:
    ls = [l for l in blk.strip().split('\n') if l]
    if len(ls) < 2: continue
    a = ls[0].split(' --> ')[0]; h, m, s = a.split(':'); cues.append([int(h)*3600 + int(m)*60 + float(s), ' '.join(ls[1:])])
def spoken(t):
    for a, b in [('IUCN', 'I.U.C.N.'), ('GBIF', 'G.B.I.F.'), ('URL', 'U.R.L.'), ('…', ''), ('(', ''), (')', ''), ('’', "'"),
                 ('180,090', 'about a hundred and eighty thousand'), ('57,974', 'Nearly fifty-eight thousand'),
                 ('2,376', 'Nearly twenty-four hundred'), ('Another 5,095', 'About five thousand more'), ('5,181', 'about fifty-two hundred'), ('719', 'seven hundred and nineteen'), ('2019–20', 'twenty nineteen to twenty'),
                 ('1,800', 'eighteen hundred'), ('1,600', 'sixteen hundred'), ('Here:', 'Here,')]: t = t.replace(a, b)
    return t
k = Kokoro(f'{tts}/kokoro-v1.0.onnx', f'{tts}/voices-v1.0.bin')
cmd = ['ffmpeg', '-y', '-loglevel', 'error', '-i', f'{out}/dash-for-life-v4.mp4']; fc = []; free = 0.0; T = 1.1
for i, (at, text) in enumerate(cues):
    s, sr = k.create(spoken(text), voice=voice, speed=1.0, lang='en-gb' if voice[0] == 'b' else 'en-us')
    sf.write(f'{out}/vo_{i:02d}.wav', s, sr); d = len(s) / sr / T
    st = max(at + 0.2, free); free = st + d + 0.3
    print(f'{at:6.1f} start {st:6.1f} lag {st-at:4.1f} len {d:4.1f}  {text[:50]}')
    cmd += ['-i', f'{out}/vo_{i:02d}.wav']
    fc.append(f'[{i+1}:a]aresample=48000,atempo={T},adelay={int(st*1000)}:all=1[v{i}]')
fc.append(''.join(f'[v{i}]' for i in range(len(cues))) + f'amix=inputs={len(cues)}:normalize=0,highpass=f=70,loudnorm=I=-16:TP=-1.5:LRA=11,apad[a]')
cmd += ['-filter_complex', ';'.join(fc), '-map', '0:v', '-map', '[a]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '160k', '-shortest', '-movflags', '+faststart', f'{out}/dash-for-life-v4-voice.mp4']
subprocess.run(cmd, check=True)

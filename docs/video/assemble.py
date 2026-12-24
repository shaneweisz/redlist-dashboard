import json, subprocess, sys
out = sys.argv[1]; order = (sys.argv[2].split(',') if len(sys.argv) > 2 else ['open', 'why', 's1', 's3', 's5', 's6', 's7', 'end'])
t = 0.0; marks = []; chapters = []; parts = []
for k in order:
    j = json.load(open(f'{out}/{k}.json')); d = j['dur']
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', f'{out}/{k}.mp4', '-vf', f'fade=t=in:d=0.3,fade=t=out:st={d-0.35:.2f}:d=0.3', '-c:v', 'libx264', '-crf', '19', '-preset', 'medium', '-pix_fmt', 'yuv420p', '-r', '30', f'{out}/p_{k}.mp4'], check=True)
    parts.append(f"file 'p_{k}.mp4'"); chapters.append((t, j['title']))
    for m in j.get('marks', []): marks.append({**m, 'at': t + m['at']})
    t += float(subprocess.check_output(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f'{out}/p_{k}.mp4']))
open(f'{out}/cat.txt', 'w').write('\n'.join(parts))
subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'concat', '-i', f'{out}/cat.txt', '-c', 'copy', '-movflags', '+faststart', f'{out}/dash-for-life-v4.mp4'], check=True)
ts = lambda x: f"{int(x//3600):02d}:{int(x%3600//60):02d}:{x%60:06.3f}"
mm = lambda x: f"{int(x//60)}:{int(x%60):02d}"
open(f'{out}/dash-for-life-v4.vtt', 'w').write('WEBVTT\n\n' + '\n'.join(f"{ts(m['at'])} --> {ts(m['at']+m['dur'])}\n{m['text']}\n" for m in marks))
say = lambda s: s.replace('\n', ' ').replace('IUCN', 'I-U-C-N').replace('GBIF', 'G-B-I-F').replace('2.37 million', 'two point three seven million').replace('URL', 'U-R-L').replace('…', '')
md = ['# Dash for Life video, version 4: script to read aloud', '',
      f'Total length {mm(t)}. Each line is on screen as a caption for the time shown; reading at an unhurried pace fits.',
      'Acronyms are written as they should be said: I-U-C-N and G-B-I-F as letters. CITES is left as written; say it as you prefer.', '']
ci = 0
for m in marks:
    while ci < len(chapters) and chapters[ci][0] <= m['at'] + 0.01:
        md += ['', f"## {chapters[ci][1]} ({mm(chapters[ci][0])})", '']; ci += 1
    md.append(f"- **{mm(m['at'])}** ({m['dur']:.0f} s) {say(m['text'])}")
open(f'{out}/dash-for-life-v4-script.md', 'w').write('\n'.join(md) + '\n')
print(mm(t), [(mm(c[0]), c[1]) for c in chapters])

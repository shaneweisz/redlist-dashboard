# Explainer video

Sources for the Dash for Life explainer video. The video is a scripted screen
recording of the live site (https://dashforlife.org) with captions, highlights
and zooms added; the data shown is whatever the site serves when it is recorded.

Rendered video and audio files are not kept in the repo.

| File | What it is |
|---|---|
| `record.js` | The storyboard: one function per section, with the caption text. |
| `recorder.js` | Playwright recorder: cursor, highlight ring, zoom, caption band, cuts. |
| `assemble.py` | Joins the sections and writes the caption file and read-aloud script. |
| `voiceover.py` | Optional synthetic voice-over (Kokoro), one clip per caption. |
| `script.md` | The read-aloud script with timings, as last generated. |
| `captions.vtt` | The captions as a WebVTT file, as last generated. |

## Rebuilding

Needs Node with Playwright and Chromium, `ffmpeg`, and Python 3.

```sh
cd docs/video
node record.js out              # records every section into out/
ONLY=s4,s5 node record.js out   # re-records only those sections
python3 assemble.py out         # out/dash-for-life-v3.mp4, .vtt and -script.md
```

The voice-over also needs `pip install kokoro-onnx soundfile` and the Kokoro
model files (`kokoro-v1.0.onnx`, `voices-v1.0.bin`) in a folder of your choice:

```sh
python3 voiceover.py out <model-folder> bm_george
```

Counts quoted in captions are partly read from the page at record time and
partly written into `record.js`. After a data sync, check each section's frames
against its captions before publishing.

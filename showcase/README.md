# Fracton vertical showcase, third cut

The 36-second edit uses screens of the running web app at 1080 × 2400, recorded by `takes.mjs` in a throwaway headless Chrome. The search, timing chart, combination detail, pill designs, alerts and journal all come from the app. The history is fictional. The phone shell, camera, titles, background and tap indicators are rendered separately. The tap positions are saved with the screens, and the scroll uses a measured 840-pixel offset between its two views. Page changes slide between the recorded screens. The chart reveal is recorded with the page's clock slowed down, and adjacent frames are blended. The status bar in `system-bar.png` is an Android demo-mode capture showing 6:00 and 4G.

## New screens and pictures

Start the app with `npm run dev` in fracton-site, then run these from showcase:

```powershell
node takes.mjs
node stills.mjs
node pictures.mjs
```

- `takes.mjs` records the film's screens into work/takes. Name chapters (`search`, `combos`, `labs`, `diary`, `stats`) to retake only those.
- `stills.mjs` takes the phone and desktop pictures into work/stills with the fictional journal in `history.js`. Name `reference`, `samples` or `journal` to retake only those.
- `pictures.mjs` writes the homepage tour, the README pictures and the store screenshots.
- `rig.mjs` drives the browser. It always starts with an empty profile and never touches a personal journal.

## Render on Windows

Extract the source ZIP into an empty folder and keep the two sibling directories together. The included fracton-site directory contains only the iris and the six font files with their licenses. The same paths work in a checkout after installing the app dependencies. Record the screens first as described above. Media files are excluded from Git.

Run these commands from showcase with Node 24+, Python 3.9, FFmpeg and ffprobe on PATH. The GPU needs OpenGL 3.3. For video encoding use NVENC or add `--cpu` to the last line to use libx264.

```powershell
npm ci
python -m venv work/env
$p = ".\work\env\Scripts\python.exe"
& $p -m pip install -r requirements.txt
& $p fonts.py
node art.mjs
& $p score.py
& $p check.py
& $p film.py
```

The master lands in output/Fracton-Vertical-v3.mp4. For the homepage copy, run

```powershell
ffmpeg -i output/Fracton-Vertical-v3.mp4 -vf scale=720:1280:flags=lanczos -c:v libx264 -preset medium -threads 8 -crf 19 -maxrate 1700k -bufsize 4M -movflags +faststart -c:a aac -b:a 128k ../fracton-site/public/videos/fracton-v3.mp4
```

## Edit

- `check.py` projects the device corners in every frame to check that no part of the phone leaves the video.
- `film.py` defines the camera paths, cut times, holds and touch points. `stage.glsl` draws the device and materials. Use `& $p film.py --frames 3.6 8.5 15 24.3 34.5` to inspect stills in work/.
- `art.mjs` defines the chapter titles and closing line. `brand.mjs` draws the wordmark. `node art.mjs --wide` also exports the README banner and Google Play feature graphic to work/.
- `score.py` generates the original instrumental and tap sounds at 48 kHz. A bar is 2.4 seconds at 100 BPM.
- `& $p package_source.py` rebuilds the ZIP with just the selected takes, source, typefaces, licenses and iris.

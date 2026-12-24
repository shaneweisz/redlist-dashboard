// Recorder v2: screencast frames + timestamps; injected cursor, caption band, ring; CSS zoom on <body>; cut ranges; narration marks.
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const W = 1440, H = 810, DSF = 4 / 3;

const OVERLAY = () => {
  const mk = () => {
    if (document.getElementById('__vid') || !document.documentElement) return;
    const root = document.createElement('div'); root.id = '__vid';
    root.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483647;font-family:Inter,system-ui,sans-serif';
    root.innerHTML = `
      <style>
        #__band{position:absolute;left:0;right:0;bottom:0;height:200px;background:linear-gradient(to bottom,rgba(9,9,11,0),rgba(9,9,11,.95) 42%,rgba(9,9,11,.99));opacity:0;transition:opacity .35s}
        #__band.on{opacity:1}
        #__wrap{position:absolute;left:0;right:0;bottom:22px;text-align:center;transition:opacity .25s}
        #__chap{color:#34d399;font-size:15px;font-weight:700;letter-spacing:.16em;text-transform:uppercase;margin-bottom:7px}
        #__cap{color:#fff;font-size:28px;line-height:1.32;font-weight:600;letter-spacing:-.01em;white-space:pre-line;text-shadow:0 2px 12px rgba(0,0,0,.8)}
        #__cur{position:absolute;left:0;top:0;width:26px;height:26px;margin:-2px 0 0 -2px;filter:drop-shadow(0 2px 3px rgba(0,0,0,.6))}
        #__ring{position:absolute;border:2.5px solid #34d399;border-radius:9px;box-shadow:0 0 0 4px rgba(52,211,153,.18);opacity:0;transition:opacity .3s}
        #__ring.on{opacity:1}
        .__rip{position:absolute;width:14px;height:14px;margin:-7px;border-radius:50%;border:2px solid #fff;animation:__rip .5s ease-out forwards}
        @keyframes __rip{to{transform:scale(3.6);opacity:0}}
      </style>
      <div id="__ring"></div><div id="__band"><div id="__wrap"><div id="__chap"></div><div id="__cap"></div></div></div>
      <svg id="__cur" viewBox="0 0 24 24"><path d="M3 2l7.5 18 2.4-7.1L20 10.5z" fill="#fff" stroke="#000" stroke-width="1.6" stroke-linejoin="round"/></svg>`;
    document.documentElement.appendChild(root);
    const cur = root.querySelector('#__cur');
    const pos = JSON.parse(sessionStorage.__cur || '[720,400]');
    cur.style.left = pos[0] + 'px'; cur.style.top = pos[1] + 'px';
    window.addEventListener('mousemove', e => { cur.style.left = e.clientX + 'px'; cur.style.top = e.clientY + 'px'; sessionStorage.__cur = JSON.stringify([e.clientX, e.clientY]); }, true);
    window.addEventListener('mousedown', e => { const r = document.createElement('div'); r.className = '__rip'; r.style.left = e.clientX + 'px'; r.style.top = e.clientY + 'px'; root.appendChild(r); setTimeout(() => r.remove(), 600); }, true);
    window.__cap = (t, ch) => { const b = root.querySelector('#__band'), w = root.querySelector('#__wrap'); if (!t) { b.classList.remove('on'); return; } w.style.opacity = 0; setTimeout(() => { root.querySelector('#__cap').textContent = t; root.querySelector('#__chap').textContent = ch || ''; w.style.opacity = 1; b.classList.add('on'); }, 200); };
    window.__ring = r => { const g = root.querySelector('#__ring'); if (!r) { g.classList.remove('on'); return; } Object.assign(g.style, { left: r.x - 5 + 'px', top: r.y - 5 + 'px', width: r.width + 10 + 'px', height: r.height + 10 + 'px' }); g.classList.add('on'); };
    window.__z = { s: 1, tx: 0, ty: 0 };
    window.__zoom = (r, maxS, ms) => {
      const W = innerWidth, H = innerHeight, z = window.__z, b = document.body;
      b.style.transformOrigin = '0 0'; b.style.transition = `transform ${ms || 800}ms cubic-bezier(.45,0,.2,1)`;
      if (!r) { window.__z = { s: 1, tx: 0, ty: 0 }; b.style.transform = 'none'; return; }
      const u = { x: (r.x - z.tx) / z.s, y: (r.y - z.ty) / z.s, w: r.width / z.s, h: r.height / z.s };   // rect in unzoomed coords
      const s = Math.max(1, Math.min(maxS || 2.2, 0.86 * W / u.w, 0.74 * (H - 150) / u.h));
      let tx = W / 2 - s * (u.x + u.w / 2), ty = (H - 150) / 2 - s * (u.y + u.h / 2);
      tx = Math.min(0, Math.max(W - s * W, tx)); ty = Math.min(0, Math.max(H - s * H, ty));
      window.__z = { s, tx, ty }; b.style.transform = `translate(${tx}px,${ty}px) scale(${s})`;
    };
  };
  mk(); document.addEventListener('DOMContentLoaded', mk); setInterval(mk, 200);
};

exports.start = async (outDir, { overlay = true } = {}) => {
  outDir = path.resolve(outDir); fs.rmSync(outDir, { recursive: true, force: true }); fs.mkdirSync(outDir, { recursive: true });
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: DSF, colorScheme: 'dark' });
  await ctx.route('https://cdn.jsdelivr.net/npm/world-atlas@2/*', r => r.fulfill({ body: fs.readFileSync(path.join(__dirname, 'package', r.request().url().split('/').pop())), contentType: 'application/json', headers: { 'access-control-allow-origin': '*' } }));
  if (overlay) await ctx.addInitScript(OVERLAY);
  const p = await ctx.newPage();
  const cdp = await ctx.newCDPSession(p);
  const frames = []; let n = 0, on = false, skew = null;
  cdp.on('Page.screencastFrame', f => {
    cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {});
    if (!on) return;
    if (skew === null) skew = Date.now() / 1000 - f.metadata.timestamp;
    const file = path.join(outDir, `f${String(n++).padStart(6, '0')}.jpg`);
    fs.writeFileSync(file, Buffer.from(f.data, 'base64')); frames.push({ file, t: f.metadata.timestamp + skew });
  });
  const now = () => Date.now() / 1000;
  let mx = 720, my = 400; const cuts = []; let cutAt = null;
  const A = {
    p, b, marks: [],
    async rec() { on = true; await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 93, maxWidth: 1920, maxHeight: 1080, everyNthFrame: 1 }); await p.waitForTimeout(250); },
    hold: ms => p.waitForTimeout(ms),
    cutStart() { cutAt = now(); }, cutEnd() { if (cutAt) cuts.push([cutAt, now()]); cutAt = null; },
    // start a narration line: caption + mark; returns a promise that resolves when the line (plus a breath) is over
    chapter: '',
    // show a caption for long enough to read; returns a function that waits out the remainder
    say(text, extra = 0) { const words = text.split(/\s+/).length; const dur = Math.max(3.4, words / 2.6 + 1.4) + extra; A.marks.push({ t: now(), text, chapter: A.chapter, dur }); p.evaluate(([t, c]) => window.__cap && window.__cap(t, c), [text, A.chapter]).catch(() => {}); const end = Date.now() + dur * 1000; return () => p.waitForTimeout(Math.max(0, end - Date.now())); },
    cap: t => p.evaluate(t => window.__cap(t), t || ''),
    cut: async fn => { A.cutStart(); try { await fn(); } finally { A.cutEnd(); } },
    async ring(loc) { if (!loc) return p.evaluate(() => window.__ring(null)); const r = loc.boundingBox ? await loc.boundingBox() : loc; await p.evaluate(r => window.__ring(r), r); },
    async zoom(loc, maxS, ms = 800) { const r = !loc ? null : loc.boundingBox ? await loc.boundingBox() : loc; await p.evaluate(([r, s, ms]) => window.__zoom(r, s, ms), [r, maxS, ms]); await p.waitForTimeout(ms + 120); },
    async move(x, y, ms = 650) { const sx = mx, sy = my, steps = Math.max(8, Math.round(ms / 16)); for (let i = 1; i <= steps; i++) { const k = i / steps, e = k < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2; await p.mouse.move(sx + (x - sx) * e, sy + (y - sy) * e); await p.waitForTimeout(16); } mx = x; my = y; },
    async to(loc, ms) { const r = await loc.boundingBox(); await A.move(r.x + r.width / 2, r.y + r.height / 2, ms); },
    async click(loc, ms) { await A.to(loc, ms); await p.waitForTimeout(220); await p.mouse.down(); await p.waitForTimeout(70); await p.mouse.up(); },
    async stop(mp4) {
      await p.waitForTimeout(300); on = false; const tEnd = now(); await cdp.send('Page.stopScreencast'); await b.close();
      const t0 = frames[0].t;
      const vt = t => t - t0 - cuts.reduce((a, [s, e]) => a + Math.max(0, Math.min(t, e) - Math.max(s, t0)) * (t > s ? 1 : 0), 0);
      const kept = frames.filter(f => !cuts.some(([s, e]) => f.t > s && f.t < e));
      let s = 'ffconcat version 1.0\n';
      kept.forEach((f, i) => { const d = (i + 1 < kept.length ? vt(kept[i + 1].t) : vt(tEnd)) - vt(f.t); s += `file '${f.file}'\nduration ${Math.max(d, 0.001).toFixed(4)}\n`; });
      s += `file '${kept[kept.length - 1].file}'\n`;
      fs.writeFileSync(path.join(outDir, 'list.txt'), s);
      execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', path.join(outDir, 'list.txt'), '-vf', 'fps=30,scale=1920:1080:flags=lanczos,format=yuv420p', '-c:v', 'libx264', '-crf', '17', '-preset', 'medium', mp4]);
      const dur = vt(tEnd), marks = A.marks.map(m => ({ at: +vt(m.t).toFixed(2), dur: +m.dur.toFixed(2), chapter: m.chapter, text: m.text }));
      console.log('frames', kept.length, '/', frames.length, 'secs', dur.toFixed(1), 'cut', cuts.map(c => (c[1] - c[0]).toFixed(1)).join(','), '->', mp4);
      return { dur, marks };
    },
  };
  return A;
};

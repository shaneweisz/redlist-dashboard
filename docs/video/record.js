const { start } = require('./recorder'); const fs = require('fs');
const out = process.argv[2] || 'v3'; fs.mkdirSync(out, { recursive: true });
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null;
const HOME = 'https://dashforlife.org';
const KRUGER = 'place=-23.92917,31.46091,wdpa873&placeName=Kruger+National+Park';

// Full-screen text cards (loaded as data: URLs so the caption overlay still applies).
const CARD = body => 'data:text/html;charset=utf-8,' + encodeURIComponent(`<!doctype html><html><head><style>
 html,body{margin:0;height:100%;background:#09090b;color:#fafafa;font-family:Inter,system-ui,sans-serif;overflow:hidden}
 body{display:flex;align-items:center;justify-content:center;text-align:center}
 .q{font-size:54px;font-weight:600;line-height:1.3;letter-spacing:-.02em;max-width:1100px;margin-bottom:120px;animation:in .7s ease-out both,grow 9s linear both}
 .q em{font-style:normal;color:#34d399}
 @keyframes in{from{opacity:0;transform:translateY(18px)}to{opacity:1;transform:none}} @keyframes grow{from{scale:1}to{scale:1.05}}
 .w{margin-bottom:130px;width:1200px} .s{opacity:0;transform:translateY(16px);transition:all .7s ease-out} .s.on{opacity:1;transform:none}
 .k{font-size:120px;font-weight:700;letter-spacing:.04em;color:#34d399;line-height:1} .l{font-size:40px;color:#e4e4e7;margin:14px 0 26px}
 .r{font-size:30px;color:#a1a1aa;margin-bottom:54px}
 .n{display:flex;justify-content:center;gap:70px} .n b{display:block;font-size:76px;font-variant-numeric:tabular-nums;letter-spacing:-.03em}
 .n span{font-size:24px;color:#a1a1aa} .n .old b{color:#f87171}
</style></head><body>${body}<script>
 window.step = n => document.querySelectorAll('[data-s="' + n + '"]').forEach(e => { e.classList.add('on');
   e.querySelectorAll('[data-n]').forEach(b => { const N = +b.dataset.n, t0 = performance.now(), f = t => { const k = Math.min(1, (t - t0) / 1600), v = Math.round(N * (1 - Math.pow(1 - k, 3)));
     b.textContent = v.toLocaleString('en-GB'); if (k < 1) requestAnimationFrame(f); }; requestAnimationFrame(f); }); });
</script></body></html>`);
const hook = async (A, p, text) => {
  await A.cut(async () => { await p.goto(CARD(`<div class="q">${text.replace(/\n/g, '<br>')}</div>`)); await p.waitForFunction(() => typeof window.__cap === 'function'); });
  const d = A.say(text); await p.waitForTimeout(350); await A.cap(''); await d();   // the card itself carries the text
};
const sentenceBox = (p, re, startAt, tail) => p.evaluate(([src, startAt, tail]) => {
  const re = new RegExp(src, 'i'), w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let n;
  while ((n = w.nextNode())) { const i = n.nodeValue.search(re); if (i < 0) continue;
    const r = document.createRange(), s0 = n.nodeValue.lastIndexOf(startAt, i); r.setStart(n, s0 >= 0 ? s0 : i); r.setEnd(n, Math.min(n.nodeValue.length, i + tail));
    let b = r.getBoundingClientRect(), el = n.parentElement;
    while (el && !(el.scrollHeight > el.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(el).overflowY))) el = el.parentElement;
    if (el) { el.scrollTop += b.y - 300; b = r.getBoundingClientRect(); }
    return { x: b.x, y: b.y, width: b.width, height: b.height }; }
  return null; }, [re.source, startAt, tail]);

const sections = {
  // ------------------------------------------------------------ cold open
  open: ['One assessment', async (A, p, h) => {
    await A.cut(async () => { await p.goto(HOME + '/?taxa=mammals&species=sis-16892&tab=redlist', { waitUntil: 'networkidle' }); await p.getByText(/RATIONALE/i).first().waitFor({ timeout: 40000 }); await h.idle(1500); });
    const as = await h.box(p.getByText(/Assessed:/).first());
    let d = A.say('The koala’s global Red List assessment dates from 2014.');
    await A.zoom({ x: as.x - 20, y: as.y - 110, width: 560, height: 170 }, 2.1, 1400); await d();
    await A.zoom(null, null, 500); const sr = await sentenceBox(p, /border-?line/, 'Here we consider', 52); await A.hold(300);
    d = A.say('It describes the status as borderline\nbetween Near Threatened and Vulnerable.');
    await A.zoom({ x: sr.x - 10, y: sr.y - 70, width: sr.width + 20, height: sr.height + 150 }, 1.7);
    const z = await p.evaluate(() => window.__z); await A.ring({ x: sr.x * z.s + z.tx, y: sr.y * z.s + z.ty, width: sr.width * z.s, height: sr.height * z.s }); await d(); await A.ring(null);
    d = A.say('Since then came the 2019–20 bushfires, and Australia listed its eastern koalas as Endangered.\nThe global assessment still dates from 2014.'); await A.zoom(null, null, 5000); await d();
  }],
  // ------------------------------------------------------------ why it matters
  why: ['Why it matters', async (A, p, h) => {
    let nums; await A.cut(async () => { await p.goto(HOME, { waitUntil: 'networkidle' });
      nums = (await h.row('All Species').innerText()).match(/\d[\d,]{3,}/g).map(x => +x.replace(/,/g, ''));
      await p.goto(CARD(`<div class="w"><div class="k s" data-s="1">IUCN</div><div class="l s" data-s="1">International Union for Conservation of Nature</div>
        <div class="r s" data-s="2">The Red List of Threatened Species: the global reference for extinction risk</div>
        <div class="n"><div class="s" data-s="3"><b data-n="${nums[0]}">0</b><span>species described</span></div><div class="s" data-s="3"><b data-n="${nums[1]}">0</b><span>with a Red List assessment</span></div>
        <div class="s old" data-s="4"><b data-n="${nums[2]}">0</b><span>assessed over ten years ago</span></div></div></div>`)); await p.waitForFunction(() => typeof window.__cap === 'function'); });
    const f = n => n.toLocaleString('en-GB'), st = n => p.evaluate(n => window.step(n), n);
    await st(1); await A.hold(500); await st(2); let d = A.say('IUCN, the International Union for Conservation of Nature, keeps the Red List:\nthe global reference for extinction risk, used in law, funding and planning.'); await d();
    await st(3); d = A.say(`Of about ${(nums[0] / 1e6).toFixed(2)} million described species, ${f(nums[1])} have an assessment.`); await d();
    await st(4); d = A.say(`An assessment counts as out of date after ten years.\n${f(nums[2])} have passed that mark.`); await d();
    d = A.say('Which should be looked at first?'); await d();
  }],
  // ------------------------------------------------------------ 1
  s1: ['Filtering to a list', async (A, p, h) => {
    await A.cut(async () => { await p.goto(HOME, { waitUntil: 'networkidle' }); await p.waitForTimeout(600); });
    const all = h.row('All Species'), head = await h.box(p.locator('thead').first()), ar = await h.box(all);
    let d = A.say('Dash for Life is a free dashboard for answering that.');
    await A.zoom({ x: ar.x, y: head.y, width: ar.width, height: ar.y + ar.height - head.y + 50 }, 1.4, 2500); await d();
    await A.zoom(null, null, 600); const chip = p.getByText(/Amphibians, threatened/).first(); await A.to(chip, 600); await A.ring(chip); await A.hold(500); await A.ring(null); await A.click(chip, 100);
    await A.cut(async () => { await p.getByText(/of 8,099 assessed/).first().waitFor(); await h.idle(2500); });
    const cnt = p.getByText(/of 8,099 assessed/).first(); const n1 = (await cnt.innerText()).match(/[\d,]+/)[0];
    d = A.say(`One example. Chytrid fungus has driven amphibian declines worldwide.\nThreatened amphibians whose assessment mentions it: ${n1}.`);
    await A.zoom(await h.box(cnt, r => ({ x: r.x - 20, y: r.y - 14, width: 560, height: 120 })), 1.9); await d();
    await A.zoom(null, null, 500); await A.click(p.locator('button', { hasText: /^10\+ yrs old$/ }), 300); await A.hold(900);
    const n2 = (await cnt.innerText()).match(/[\d,]+/)[0];
    d = A.say(`One click on a chart narrows it:\nlast assessed more than ten years ago, ${n2}.`);
    await A.zoom(await h.box(cnt, r => ({ x: r.x - 20, y: r.y - 14, width: 760, height: 330 })), 1.6); await d(); await A.zoom(null, null, 500);
  }],
  // ------------------------------------------------------------ 3
  s3: ['Data Deficient species', async (A, p, h) => {
    await hook(A, p, 'Data Deficient means too little was known to judge the risk.\nWhere is there now more to go on?');
    await A.cut(async () => { await p.goto(HOME + '/?taxa=mammals', { waitUntil: 'networkidle' }); await p.waitForTimeout(1500); });
    await A.click(p.locator('text="Data Deficient" >> visible=true').first(), 300); await A.hold(900);
    const cnt = p.getByText(/of 6,060 assessed/).first(); const n = (await cnt.innerText()).match(/[\d,]+/)[0];
    let d; await A.hold(400); await A.click(p.locator('button[title^="Narrow the charts"]').first(), 300); await A.hold(600);
    const nh = p.locator('th[title^="GBIF records dated after"]').first(); await A.click(nh, 300); await A.hold(1000);
    const cap = h.row('Hydrochoerus isthmius'); const tr = await h.box(cap), nb = await h.box(nh), tb = await h.box(p.locator('table').last());
    d = A.say(`${n} Data Deficient mammals, sorted by GBIF occurrence records\ndated after the assessment.`);
    await A.zoom({ x: tb.x, y: nb.y - 34, width: nb.x + nb.width + 24 - tb.x, height: tr.y + tr.height + 70 - (nb.y - 34) }, 1.45); await A.hold(500); await A.ring(nh); await d();
    d = A.say('Lesser Capybara: assessed in 2016.\nAbout 1,600 of its 1,800 records are dated since.'); await A.ring(cap); await d(); await A.ring(null);
    await A.zoom(null, null, 500); await A.click(p.getByText('Hydrochoerus isthmius').first(), 300);
    await A.cut(async () => { await p.getByText(/mapped GBIF records/).waitFor({ timeout: 40000 }); await h.idle(2500); });
    await A.click(p.locator('button', { hasText: /IUCN Red List Assessments/ }).last(), 300);
    await A.cut(async () => { await p.getByText(/RATIONALE/i).first().waitFor({ timeout: 40000 }); await p.waitForTimeout(800); });
    const rat = p.getByText(/listed as Data Deficient in view/).first();
    d = A.say('The assessment’s reason: no information\non population or on extent of occurrence.');
    await A.zoom(await h.box(rat, r => ({ x: r.x - 10, y: r.y - 60, width: Math.min(r.width, 640) + 20, height: r.height + 80 })), 1.9); await A.hold(400); await A.ring(rat); await d(); await A.ring(null);
    await A.zoom(null, null, 500); await A.click(p.locator('button', { hasText: /^GBIF$/ }).last(), 300); await A.hold(1200);
    const mr = await h.box(p.locator('.maplibregl-map, .maplibregl-canvas').first());
    await A.move(mr.x + mr.width * 0.2, mr.y + mr.height * 0.85, 500);
    d = A.say('The records since span Panama, Colombia and Venezuela.\nWhether they change the picture is for the assessor to judge.');
    await A.zoom({ x: mr.x, y: mr.y - 30, width: mr.width, height: mr.height * 0.86 }, 1.55, 3500); await d(); await A.zoom(null, null, 500);
  }],
  s3b: ['Close to a threshold', async (A, p, h) => {
    await hook(A, p, 'Which species were already close to a threatened category\nwhen they were last assessed?');
    const q = encodeURIComponent('"close to qualifying" OR "almost qualifies" OR "nearly qualifies"');
    await A.cut(async () => { await p.goto(`${HOME}/?taxa=mammals&categories=NT&outdated=yes&trends=Decreasing&text=${q}&sort=totalGbif`, { waitUntil: 'networkidle' }); await p.getByText(/of 6,060 assessed/).first().waitFor(); await h.idle(3000); });
    const cnt = p.getByText(/of 6,060 assessed/).first(); const n = (await cnt.innerText()).match(/[\d,]+/)[0];
    let d = A.say(`Near Threatened mammals, declining, last assessed over ten years ago,\nwhose text says they are close to qualifying as threatened: ${n}.`);
    await A.zoom(await h.box(cnt, r => ({ x: r.x - 20, y: r.y - 14, width: 700, height: 150 })), 1.7); await d();
    d = A.say('Among them the Plains Zebra, last assessed in 2016.');
    const list = await h.box(p.locator('table').last()); await A.zoom({ x: list.x, y: list.y, width: list.width, height: 300 }, 1.9); await A.hold(700); await A.ring(h.row('Equus quagga')); await d(); await A.ring(null); await A.zoom(null, null, 500);
  }],
  // ------------------------------------------------------------ 4
  s4: ['Specialist Groups', async (A, p, h) => {
    await hook(A, p, 'What does each Specialist Group have ahead of it?');
    await A.cut(async () => { await p.goto(HOME, { waitUntil: 'networkidle' }); await p.waitForTimeout(600); });
    const gb = p.getByText('Specialist Group', { exact: true }).first();
    await A.click(gb, 500); await h.idle(700);
    await A.click(h.row(/^\s*Mammals/).locator('button').first(), 400); await A.hold(700);
    const m = await h.box(h.row(/^\s*Mammals/)), th = await h.box(p.locator('thead').first());
    let d = A.say('Grouped by Specialist Group, the table gives each one its species described,\nassessed, and assessed more than ten years ago.');
    await A.zoom({ x: m.x, y: th.y, width: m.width, height: 400 }, 1.45); await d();
    const row = h.row('Australasian Marsupial'); const sg = p.getByText('Australasian Marsupial and Monotreme Specialist Group').first();
    d = A.say('Australasian marsupials and monotremes:\n270 assessed, 180 of them more than ten years ago.'); await A.ring(row); await d(); await A.ring(null); await A.zoom(null, null, 500);
    await A.click(sg, 300);
    await A.cut(async () => { await p.getByText(/Species Assessed/).first().waitFor(); await h.idle(2500); });
    await A.click(p.locator('button', { hasText: /^Scatter$/ }).first(), 400); await A.hold(1200);
    d = A.say('The scatter view plots each species: year of assessment against GBIF records.\nThe shaded band is the ten-year mark.');
    await A.zoom({ x: 928, y: 96, width: 500, height: 640 }, 1.2, 3000); await d(); await A.zoom(null, null, 500);
  }],
  // ------------------------------------------------------------ 5
  s5: ['A protected area', async (A, p, h) => {
    await hook(A, p, 'What lives in a protected area,\nand how much of it has been assessed?');
    // The place search box depends on two third-party services; open the park by its link so a search outage cannot break the recording.
    await A.cut(async () => { await p.goto(`${HOME}/?origin=place&taxa=all&${KRUGER}`, { waitUntil: 'networkidle' }); await p.getByText(/with GBIF records here/).first().waitFor({ timeout: 90000 }); await h.idle(9000); });
    const hd = await h.box(p.getByText(/with GBIF records here/).first());
    let d = A.say('Pick any protected area. Here, Kruger National Park.'); await A.zoom({ x: 0, y: hd.y - 60, width: 900, height: 160 }, 1.6); await d(); await A.zoom(null, null, 500);
    await A.click(p.locator('button', { hasText: /^Tree$/ }).first(), 300); await A.hold(900);
    d = A.say('2,376 assessed species have records inside the park,\nsplit here by group.'); await A.zoom({ x: 928, y: 60, width: 500, height: 360 }, 1.7); await d();
    await A.zoom(null, null, 500); const aw = p.getByText(/Awaiting 1st Assessment/).first(); await A.ring(aw.locator('xpath=..')); await A.hold(500);
    await A.click(aw, 300); await A.ring(null);
    await A.cut(async () => { await p.getByText(/Awaiting 1st assessment ×/i).first().waitFor({ timeout: 60000 }).catch(() => {}); await h.idle(9000); });
    await A.move(700, 560, 400);
    d = A.say('Another 5,095 species recorded in the park have no assessment:\nmostly invertebrates and plants.'); await A.zoom({ x: 928, y: 60, width: 500, height: 330 }, 1.7); await d(); await A.zoom(null, null, 500);
    if (process.env.SCATTER) { await A.click(p.getByText(/^Species Assessed$/).first(), 300); await A.cut(async () => { await h.idle(8000); });
      await A.click(p.locator('button', { hasText: /^Scatter$/ }).first(), 300); await A.cut(async () => { await h.idle(4000); });
      d = A.say('The scatter view plots every species:\nyear of assessment against GBIF records.'); await A.zoom({ x: 928, y: 96, width: 500, height: 640 }, 1.2, 3000); await d(); await A.zoom(null, null, 500); }
  }],
  // ------------------------------------------------------------ 6
  s6: ['Species with no assessment', async (A, p, h) => {
    await hook(A, p, 'And the species that have never been assessed?');
    await A.cut(async () => { await p.goto(HOME, { waitUntil: 'networkidle' }); await p.waitForTimeout(500); });
    const chip = p.getByText(/Plants, endemic to Madagascar/).first(); await A.to(chip, 500); await A.ring(chip); await A.hold(500); await A.ring(null); await A.click(chip, 100);
    await A.cut(async () => { await p.getByText(/awaiting 1st assessment/).first().waitFor({ timeout: 60000 }); await h.idle(6000); });
    const cnt = p.getByText(/awaiting 1st assessment/).first();
    let d = A.say('Flowering plants found only in Madagascar, with no assessment: 5,181.');
    await A.zoom(await h.box(cnt, r => ({ x: r.x - 20, y: r.y - 14, width: 520, height: 110 })), 1.9); await d();
    await A.zoom(null, null, 500); await A.click(p.locator('button', { hasText: /^Tree$/ }).first(), 300); await A.hold(1000);
    d = A.say('The tree view groups them by order and family.'); await A.zoom({ x: 870, y: 60, width: 560, height: 420 }, 1.5, 2500); await d(); await A.zoom(null, null, 500);
  }],
  // ------------------------------------------------------------ 7
  s7: ['Sources and limits', async (A, p, h) => {
    await A.cut(async () => { await p.goto(HOME, { waitUntil: 'networkidle' }); await p.waitForTimeout(600); });
    const head = await h.box(p.locator('thead').first());
    let d = A.say('Built on the IUCN Red List, GBIF and the Catalogue of Life.\nGBIF records are unverified; some are captive or misidentified.'); await A.zoom({ x: head.x, y: head.y, width: head.width, height: 330 }, 1.25, 6000); await d(); await A.zoom(null, null, 500);
  }],
};

const END = `<!doctype html><html><head><style>
 html,body{margin:0;height:100%;background:#09090b;color:#fafafa;font-family:Inter,system-ui,sans-serif}
 body{display:flex;align-items:center;justify-content:center;text-align:center}
 h1{font-size:92px;margin:0 0 20px;letter-spacing:-.03em;color:#34d399} h2{font-size:38px;font-weight:500;margin:0 0 70px;color:#e4e4e7}
 p{font-size:30px;line-height:1.5;color:#d4d4d8;margin:0 0 16px} .f{color:#a1a1aa}
 .a{opacity:0;animation:in .6s ease-out forwards} @keyframes in{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}
</style></head><body><div>
 <h1 class="a">dashforlife.org</h1>
 <h2 class="a" style="animation-delay:.5s">Free. No account needed.</h2>
 <p class="a" style="animation-delay:1.3s">An independent PhD research project at the University of Cambridge.<br>Not affiliated with or endorsed by IUCN.</p>
 <p class="f a" style="animation-delay:2.1s">Scripted recording of the live site, December 2026. Data not altered.<br>Captions, highlights and zooms added.</p>
</div></body></html>`;

(async () => {
  for (const [key, [title, fn]] of Object.entries(sections)) {
    if (ONLY && !ONLY.includes(key)) continue;
    const A = await start(`${out}/f_${key}`); const p = A.p; A.chapter = title;
    const h = {
      row: t => p.locator('tr', { hasText: t }).first(),
      rowIn: t => p.locator('tr, [role=row], li, div.flex', { hasText: t }).filter({ has: p.locator('button') }).last(),
      box: async (loc, f) => { const r = await loc.boundingBox(); return f ? f(r) : r; },
      idle: async ms => { await p.waitForLoadState('networkidle').catch(() => {}); await p.waitForTimeout(ms || 1000); },
    };
    try {
      await p.goto(HOME, { waitUntil: 'networkidle', timeout: 90000 }); await A.rec(); A.cutStart(); A.cutEnd();
      await fn(A, p, h); await A.cap(''); await A.hold(450);
      const r = await A.stop(`${out}/${key}.mp4`); fs.writeFileSync(`${out}/${key}.json`, JSON.stringify({ title, ...r }, null, 1));
    } catch (e) { console.error('SECTION FAILED', key, String(e).slice(0, 700)); await p.screenshot({ path: `${out}/fail-${key}.png` }).catch(() => {}); await A.b.close().catch(() => {}); }
  }
  if (!ONLY || ONLY.includes('end')) {
    const A = await start(`${out}/f_end`, { overlay: false }); await A.p.setContent('<body style="background:#09090b">'); await A.rec(); await A.p.setContent(END); await A.hold(7000);
    const r = await A.stop(`${out}/end.mp4`); fs.writeFileSync(`${out}/end.json`, JSON.stringify({ title: 'End', ...r }));
  }
})();

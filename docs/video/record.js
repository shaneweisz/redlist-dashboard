const { start } = require('./recorder'); const fs = require('fs');
const out = process.argv[2] || 'v3'; fs.mkdirSync(out, { recursive: true });
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null;
const HOME = 'https://dashforlife.org';
const KRUGER = 'place=-23.92917,31.46091,wdpa873&placeName=Kruger+National+Park';

const sections = {
  // ------------------------------------------------------------------ 1
  s1: ['The scale', async (A, p, h) => {
    await A.cut(async () => { await p.goto(HOME, { waitUntil: 'networkidle' }); await p.waitForTimeout(800); });
    let d = A.say('Dash for Life is a free dashboard for the IUCN Red List community.'); await A.hold(600); await d();
    const all = h.row('All Species'), head = await h.box(p.locator('thead').first()), ar = await h.box(all);
    d = A.say('About 2.37 million described species.\n180,090 have a Red List assessment.');
    await A.zoom({ x: ar.x, y: head.y, width: ar.width, height: ar.y + ar.height - head.y + 50 }, 1.45); await d();
    d = A.say('57,974 of those assessments are more than ten years old.'); await A.ring(all.locator('td').last()); await d(); await A.ring(null);
    d = A.say('The table breaks this down by group.\nThree example filters sit underneath.'); await A.zoom(null);
    const chip = p.getByText(/Amphibians, threatened/).first(); await A.to(chip, 900);
    const c1 = await h.box(p.getByText(/Turtles, Data Deficient/).first()), c3 = await h.box(p.getByText(/Plants, endemic/).first());
    await A.ring({ x: c1.x, y: c1.y, width: c3.x + c3.width - c1.x, height: c1.height }); await d(); await A.ring(null);
  }],
  // ------------------------------------------------------------------ 2
  s2: ['Filtering to a list', async (A, p, h) => {
    await A.cut(async () => { await p.goto(HOME, { waitUntil: 'networkidle' }); await p.waitForTimeout(500); });
    const chip = p.getByText(/Amphibians, threatened/).first(); await A.to(chip, 500); await A.hold(300); await A.click(chip, 100);
    await A.cut(async () => { await p.getByText(/of 8,099 assessed/).first().waitFor(); await h.idle(2500); });
    const cnt = p.getByText(/of 8,099 assessed/).first(); const n1 = (await cnt.innerText()).match(/[\d,]+/)[0];
    let d = A.say(`Threatened amphibians whose assessment text mentions chytrid: ${n1} species.`);
    await A.zoom(await h.box(cnt, r => ({ x: r.x - 20, y: r.y - 14, width: 560, height: 120 })), 1.9); await d();
    d = A.say('Each row shows the passage that matched,\nand the section of the assessment it comes from.');
    const list = await h.box(p.locator('table').last()); await A.zoom({ x: list.x, y: list.y, width: list.width, height: 380 }, 1.9); await d();
    await A.zoom(null); await A.click(p.locator('button', { hasText: /^10\+ yrs old$/ })); await A.hold(1200);
    const n2 = (await cnt.innerText()).match(/[\d,]+/)[0];
    d = A.say(`Click a chart to filter further.\nLast assessed over ten years ago: ${n2} species.`);
    await A.zoom(await h.box(cnt, r => ({ x: r.x - 20, y: r.y - 14, width: 760, height: 330 })), 1.6); await d();
    d = A.say('Category, year, country, threats, habitat, trend\nand assessor all filter in the same way.'); await A.zoom(null);
    await A.move(250, 520, 1200); await A.move(640, 560, 1400); await d();
  }],
  // ------------------------------------------------------------------ 3
  s3: ['Data Deficient species', async (A, p, h) => {
    await A.cut(async () => { await p.goto(HOME + '/?taxa=mammals', { waitUntil: 'networkidle' }); await p.waitForTimeout(1500); });
    await A.click(p.locator('text="Data Deficient" >> visible=true').first()); await A.hold(1200);
    const cnt = p.getByText(/of 6,060 assessed/).first(); const n = (await cnt.innerText()).match(/[\d,]+/)[0];
    let d = A.say(`Mammals listed as Data Deficient: ${n} species.`);
    await A.zoom(await h.box(cnt, r => ({ x: r.x - 20, y: r.y - 14, width: 520, height: 110 })), 1.9); await d();
    await A.zoom(null); await A.click(p.locator('button[title^="Narrow the charts"]').first()); await A.hold(800);
    const nh = p.locator('th[title^="GBIF records dated after"]').first(); await A.click(nh); await A.hold(1200);
    const cap = h.row('Hydrochoerus isthmius'); const tr = await h.box(cap), nb = await h.box(nh), tb = await h.box(p.locator('table').last());
    d = A.say('The New column counts GBIF records\ndated after each species’ assessment.');
    await A.zoom({ x: tb.x, y: nb.y - 34, width: nb.x + nb.width + 24 - tb.x, height: tr.y + tr.height + 70 - (nb.y - 34) }, 1.45); await A.hold(600); await A.ring(nh); await d();
    d = A.say('Lesser Capybara: Data Deficient, assessed in 2016.\nAbout 1,800 records, about 1,600 of them since.'); await A.ring(cap); await d(); await A.ring(null);
    await A.zoom(null, null, 600); await A.click(p.getByText('Hydrochoerus isthmius').first());
    await A.cut(async () => { await p.getByText(/mapped GBIF records/).waitFor({ timeout: 40000 }); await h.idle(2500); });
    await A.click(p.locator('button', { hasText: /IUCN Red List Assessments/ }).last());
    await A.cut(async () => { await p.getByText(/RATIONALE/i).first().waitFor({ timeout: 40000 }); await p.waitForTimeout(800); });
    const rat = p.getByText(/listed as Data Deficient in view/).first();
    d = A.say('Its assessment gives the reason: no information\non population or on extent of occurrence.');
    await A.zoom(await h.box(rat, r => ({ x: r.x - 10, y: r.y - 60, width: Math.min(r.width, 640) + 20, height: r.height + 80 })), 1.9); await A.hold(500); await A.ring(rat); await d(); await A.ring(null);
    await A.zoom(null, null, 600); await A.click(p.locator('button', { hasText: /^GBIF$/ }).last()); await A.hold(1500);
    const mr = await h.box(p.locator('.maplibregl-map, .maplibregl-canvas').first());
    await A.move(mr.x + mr.width * 0.2, mr.y + mr.height * 0.85, 600);
    d = A.say('The records since then span Panama, Colombia and Venezuela.');
    await A.zoom({ x: mr.x, y: mr.y - 30, width: mr.width, height: mr.height * 0.86 }, 1.55); await d();
    d = A.say('The count shows how much there is to check.\nWhere and when each record was made is for the assessor to weigh.'); await d();
    await A.zoom(null);
    const t1 = await h.box(p.locator('button', { hasText: /^Literature$/ }).last()), t2 = await h.box(p.locator('button', { hasText: /^CITES$/ }).last());
    d = A.say('The same page lists literature, taxonomy\nand CITES trade for the species.');
    await A.move(t1.x + t1.width / 2, t1.y + t1.height / 2, 800); await A.ring({ x: t1.x, y: t1.y, width: t2.x + t2.width - t1.x, height: t1.height }); await d(); await A.ring(null);
  }],
  s3b: ['Close to a threshold', async (A, p, h) => {
    const q = encodeURIComponent('"close to qualifying" OR "almost qualifies" OR "nearly qualifies"');
    await A.cut(async () => { await p.goto(`${HOME}/?taxa=mammals&categories=NT&outdated=yes&trends=Decreasing&text=${q}&sort=totalGbif`, { waitUntil: 'networkidle' }); await p.getByText(/of 6,060 assessed/).first().waitFor(); await h.idle(3000); });
    const cnt = p.getByText(/of 6,060 assessed/).first(); const n = (await cnt.innerText()).match(/[\d,]+/)[0];
    let d = A.say('A different kind of list: Near Threatened mammals with a decreasing trend,\nlast assessed more than ten years ago…');
    await A.zoom(await h.box(cnt, r => ({ x: r.x - 20, y: r.y - 14, width: 700, height: 150 })), 1.7); await d();
    d = A.say(`…whose text says they are close to qualifying, or almost qualify,\nfor a threatened category: ${n} species, among them the Plains Zebra.`);
    const list = await h.box(p.locator('table').last()); await A.zoom({ x: list.x, y: list.y, width: list.width, height: 300 }, 1.9); await A.hold(900); await A.ring(h.row('Equus quagga')); await d(); await A.ring(null);
    d = A.say('By their own assessments, these species were near a threshold\nand declining more than ten years ago.'); await d(); await A.zoom(null);
  }],
  // ------------------------------------------------------------------ 4
  s4: ['Specialist Groups', async (A, p, h) => {
    await A.cut(async () => { await p.goto(HOME, { waitUntil: 'networkidle' }); await p.waitForTimeout(600); });
    const gb = p.getByText('Specialist Group', { exact: true }).first();
    let d = A.say('The landing table can be grouped by country,\nrealm, Specialist Group or place.');
    const g1 = await h.box(p.getByText('Taxa', { exact: true }).first()), g2 = await h.box(p.getByText('Place', { exact: true }).first());
    await A.to(gb, 900); await A.ring({ x: g1.x - 6, y: g1.y - 4, width: g2.x + g2.width - g1.x + 12, height: g1.height + 8 }); await d(); await A.ring(null);
    await A.click(gb, 200); await h.idle(900);
    await A.click(h.row(/^\s*Mammals/).locator('button').first()); await A.hold(900);
    const m = await h.box(h.row(/^\s*Mammals/)), th = await h.box(p.locator('thead').first());
    d = A.say('Each Specialist Group sees its own counts: species described,\nassessed, and assessed more than ten years ago.');
    await A.zoom({ x: m.x, y: th.y, width: m.width, height: 400 }, 1.45); await d();
    const sg = p.getByText('Australasian Marsupial and Monotreme Specialist Group').first();
    await A.ring(h.row('Australasian Marsupial')); await A.hold(900); await A.ring(null); await A.zoom(null, null, 600);
    await A.click(sg);
    await A.cut(async () => { await p.getByText(/Species Assessed/).first().waitFor(); await h.idle(2500); });
    d = A.say('Open a group. Here: Australasian marsupials and monotremes,\nwith 270 assessed species.'); await d();
    await A.click(p.locator('button', { hasText: /^Scatter$/ }).first()); await A.hold(1500);
    d = A.say('The scatter view plots every species in the group:\nyear of latest assessment against GBIF records.'); await A.ring({ x: 932, y: 100, width: 496, height: 630 }); await A.hold(1500); await A.ring(null); await d();
    d = A.say('Colour is the Red List category. The shaded band\nmarks assessments more than ten years old.'); await d();
    d = A.say('Drag across a cluster to select those species.');
    const z = await p.evaluate(() => window.__z); const X = x => x * z.s + z.tx, Y = y => y * z.s + z.ty;
    await A.move(X(1010), Y(230), 700); await p.mouse.down(); await A.move(X(1085), Y(430), 1300); await p.mouse.up(); await A.hold(1200); await d();
    await A.zoom(null); await A.hold(600);
    await A.cut(async () => { await p.goto(HOME + '/?taxa=ssc-australasian-marsupial-monotreme', { waitUntil: 'networkidle' }); await h.idle(2500); });
    const f = p.locator('input[placeholder^="Filter by name"] >> visible=true').first(); await A.click(f); await f.pressSequentially('koala', { delay: 90 }); await A.hold(1200);
    const ko = p.getByText('Phascolarctos cinereus').first();
    d = A.say('One species from this group: the Koala.\nVulnerable, assessed in 2014, population trend decreasing.'); await A.ring(h.row('Phascolarctos cinereus')); await A.hold(1500); await A.ring(null);
    await A.click(ko);
    await A.cut(async () => { await p.getByText(/mapped GBIF records/).waitFor({ timeout: 40000 }); await h.idle(2000); });
    await A.click(p.locator('button', { hasText: /IUCN Red List Assessments/ }).last());
    await A.cut(async () => { await p.getByText(/RATIONALE/i).first().waitFor({ timeout: 40000 }); await p.waitForTimeout(800); });
    await d();
    const sentence = () => p.evaluate(() => {
      const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let n;
      while ((n = w.nextNode())) { const i = n.nodeValue.search(/border-?line/i); if (i < 0) continue;
        const r = document.createRange(), s0 = n.nodeValue.lastIndexOf('Here we consider'); r.setStart(n, s0 >= 0 ? s0 : i); r.setEnd(n, Math.min(n.nodeValue.length, i + 52));
        let b = r.getBoundingClientRect(), el = n.parentElement;
        while (el && !(el.scrollHeight > el.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(el).overflowY))) el = el.parentElement;
        if (el) { el.scrollTop += b.y - 300; b = r.getBoundingClientRect(); }
        return { x: b.x, y: b.y, width: b.width, height: b.height }; }
      return null; });
    const sr = await sentence(); await A.hold(500);
    d = A.say('Its assessment describes the status as borderline\nbetween Near Threatened and Vulnerable.');
    await A.zoom({ x: sr.x - 10, y: sr.y - 70, width: sr.width + 20, height: sr.height + 150 }, 1.7);
    const z2 = await p.evaluate(() => window.__z); await A.ring({ x: sr.x * z2.s + z2.tx, y: sr.y * z2.s + z2.ty, width: sr.width * z2.s, height: sr.height * z2.s }); await d(); await A.ring(null);
    d = A.say('Since then, in 2022, Australia listed its eastern koala populations as Endangered.\n(That listing is a national one and is not shown on the dashboard.)', 1); await d(); await A.zoom(null);
  }],
  // ------------------------------------------------------------------ 5
  s5: ['A protected area', async (A, p, h) => {
    await A.cut(async () => { await p.goto(HOME + '/?layout=place', { waitUntil: 'networkidle' }); await p.waitForTimeout(600); });
    const inp = p.getByPlaceholder(/protected area or place/i).first();
    let d = A.say('Search a protected area or any place.\nHere: Kruger National Park.');
    await A.click(inp); await inp.pressSequentially('Kruger National Park', { delay: 75 });
    const opt = p.locator('[role=option], li, button').filter({ hasText: /Kruger National Park · National Park/ }).first(); await opt.waitFor({ timeout: 20000 }); await A.hold(700); await d();
    await A.click(opt);
    await A.cut(async () => { await p.getByText(/with GBIF records here/).first().waitFor({ timeout: 60000 }); await h.idle(9000); });
    await A.click(p.locator('button', { hasText: /^Tree$/ }).first()); await A.hold(1200);
    const pane = { x: 928, y: 60, width: 500, height: 360 };
    d = A.say('2,376 assessed species have GBIF records inside the park.\nThe tree view splits them by group.'); await A.zoom(pane, 1.7); await d();
    d = A.say('Open a branch: 143 mammals, by order.');
    await A.click(h.rowIn(/^\s*Mammals/).locator('button').first()); await A.hold(1500);
    await A.zoom({ x: 928, y: 60, width: 500, height: 520 }, 1.35); await d();
    await A.zoom(null); const aw = p.getByText(/Awaiting 1st Assessment/).first(); await A.ring(aw.locator('xpath=..')); await A.hold(600);
    await A.click(aw); await A.ring(null);
    await A.cut(async () => { await p.getByText(/Awaiting 1st assessment ×/i).first().waitFor({ timeout: 60000 }).catch(() => {}); await h.idle(9000); });
    await A.move(700, 560, 500);
    d = A.say('A further 5,095 species recorded in the park have no assessment yet.\nThe same tree shows the split: mostly invertebrates and plants.'); await A.zoom({ x: 928, y: 60, width: 500, height: 330 }, 1.7); await d();
    await A.zoom(null, null, 500);
    await A.cut(async () => { await p.goto(`${HOME}/?origin=place&taxa=mammals&${KRUGER}`, { waitUntil: 'networkidle' }); await p.getByText('Loxodonta africana').first().waitFor({ timeout: 60000 }); await h.idle(5000); });
    const tb = await h.box(p.locator('table').last());
    d = A.say('For each species the list gives the records inside the park\nbeside its worldwide total.'); await A.zoom({ x: tb.x, y: tb.y - 10, width: tb.width, height: 380 }, 1.8);
    await A.ring(p.locator('th', { hasText: /GBIF here/ }).first()); await d(); await A.ring(null); await A.zoom(null);
  }],
  // ------------------------------------------------------------------ 6
  s6: ['Species with no assessment', async (A, p, h) => {
    await A.cut(async () => { await p.goto(HOME, { waitUntil: 'networkidle' }); await p.waitForTimeout(500); });
    const chip = p.getByText(/Plants, endemic to Madagascar/).first(); await A.to(chip, 600); await A.hold(300); await A.click(chip, 100);
    await A.cut(async () => { await p.getByText(/awaiting 1st assessment/).first().waitFor({ timeout: 60000 }); await h.idle(6000); });
    const cnt = p.getByText(/awaiting 1st assessment/).first();
    let d = A.say('The third example: flowering plants endemic to Madagascar\nthat have no assessment. 5,181 species.');
    await A.zoom(await h.box(cnt, r => ({ x: r.x - 20, y: r.y - 14, width: 520, height: 110 })), 1.9); await d();
    const yd = await h.box(p.getByText('Year Described').first()), gr = await h.box(p.getByText('GBIF Records').first());
    d = A.say('Charts show when the species were described\nand how many GBIF records each has.');
    await A.zoom({ x: yd.x - 16, y: yd.y - 16, width: gr.x + 270 - yd.x, height: 280 }, 1.7); await d();
    const lit = await h.box(p.getByText(/^Literature$/).first()), sc = await h.box(p.getByText('Source checklist').first());
    d = A.say('Each species carries its literature count and the checklist it comes from:\nhere, the World Checklist of Vascular Plants.');
    await A.zoom({ x: lit.x - 16, y: lit.y - 16, width: sc.x + 270 - lit.x, height: 200 }, 1.7); await d();
    await A.zoom(null); await A.click(p.locator('button', { hasText: /^Tree$/ }).first()); await A.hold(1500);
    d = A.say('The tree view groups them by order, then family.'); await A.zoom({ x: 870, y: 60, width: 560, height: 420 }, 1.5); await d(); await A.zoom(null);
  }],
  // ------------------------------------------------------------------ 7
  s7: ['Sources and limits', async (A, p, h) => {
    await A.cut(async () => { await p.goto(HOME, { waitUntil: 'networkidle' }); await p.waitForTimeout(600); });
    let d = A.say('Sources: the IUCN Red List, a monthly GBIF snapshot\nand the Catalogue of Life.'); await d();
    d = A.say('GBIF records are unverified.\nSome are captive, cultivated or misidentified.'); await d();
    d = A.say('Filters are kept in the URL,\nso any list can be shared as a link.'); await d();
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

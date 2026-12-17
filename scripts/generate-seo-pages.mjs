#!/usr/bin/env node
/* RailwayCross SEO pages generator.
 *
 * Reads a CSV of crossing names (exported from the `data_save_railwaycross` table WITHOUT any
 * location columns) and generates static, SEO-friendly pages:
 *   crossings/index.html          hub listing every crossing
 *   crossings/<slug>/index.html   one page per crossing
 *   sitemap.xml                   regenerated (homepage + crossings + existing blog pages)
 *
 * Usage:
 *   node scripts/generate-seo-pages.mjs [csvPath] [outRoot]
 *   csvPath  default: data/crossings.csv
 *   outRoot  default: repo root
 *
 * CSV: a header row; one column must be the crossing name.
 *   name aliases: name, crossing_name, cross_name, title
 *   optional safe columns (shown as facts when present):
 *     gate_no, district, city, town, state, line, nearest_station, code
 *   Any column that looks like a location/coordinate column aborts the run,
 *   so lat/lng values can never leak into the generated pages.
 */
import { readFileSync, readdirSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const SITE = 'https://railwaycross.com';
const APP_URL = 'https://app.railwaycross.com/';
const csvPath = process.argv[2] || join(process.cwd(), 'data', 'crossings.csv');
const outRoot = process.argv[3] || join(dirname(fileURLToPath(import.meta.url)), '..');

const FORBIDDEN = /(^|_)(lat|lng|lon|latitude|longitude|coords?|coordinates|geo|geolocation|point|geom|geometry|location|latlng|latlon)($|_)/i;
const NAME_ALIASES = ['name', 'crossing_name', 'cross_name', 'crossing', 'title'];
const FACT_FIELDS = [
  ['gate_no', 'Gate no.'], ['code', 'Crossing code'], ['nearest_station', 'Nearest station'],
  ['line', 'Railway line'], ['city', 'Town / city'], ['district', 'District'], ['state', 'State'],
];

/* ---------- csv ---------- */
function parseCsv(text) {
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  const rows = [];
  let row = [], field = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; } else quoted = false;
      } else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
    } else field += c;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows;
}

function esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function slugify(s) {
  return s.normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').replace(/-{2,}/g, '-');
}
function hash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0);
}
function displayName(raw) {
  const n = raw.trim().replace(/\s+/g, ' ');
  if (/\brailway\s+(cross|level\s+crossing)\b/i.test(n) || /\bcrossing\b/i.test(n)) return n;
  return n + ' Railway Cross';
}
function pickOthers(slug, all, count) {
  const rest = all.filter((c) => c.slug !== slug);
  let seed = hash(slug) || 1;
  const rnd = () => { seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  return rest.slice(0, count);
}

/* ---------- shared page furniture ---------- */
/* Landing-page dock behaviour: progress bar + pill navbar appears after the hero.
   No beta dialog on crossing pages (the hero keeps a visible beta/estimate note). */
function dockScript() {
  return `<script>(function(){var bar=document.getElementById('progress'),dock=document.getElementById('dock'),hero=document.getElementById('top'),ticking=false;function onScroll(){ticking=false;var h=document.documentElement,max=h.scrollHeight-window.innerHeight,y=window.scrollY;if(bar)bar.style.transform='scaleX('+(max>0?Math.min(1,y/max):0)+')';if(dock&&hero)dock.classList.toggle('on',y>hero.offsetHeight*.6);}function req(){if(!ticking){ticking=true;requestAnimationFrame(onScroll);}}window.addEventListener('scroll',req,{passive:true});window.addEventListener('resize',req);onScroll();})();</script>`;
}

function headCommon({ title, desc, canonical, pfx, jsonLd }) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<meta name="theme-color" content="#0F7A38">
<meta name="robots" content="index,follow">
<link rel="canonical" href="${canonical}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="RailwayCross">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${canonical}">
<meta property="og:image" content="${SITE}/assets/og-image.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="RailwayCross: know before you reach the gate">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(desc)}">
<meta name="twitter:image" content="${SITE}/assets/og-image.png">
<script type="application/ld+json">${JSON.stringify(jsonLd)}</script>
<link rel="icon" type="image/png" href="${pfx}assets/favicon.png">
<link rel="apple-touch-icon" href="${pfx}assets/favicon.png">
<link rel="stylesheet" href="${pfx}assets/common.css">
<link rel="stylesheet" href="${pfx}assets/seo.css">
<script src="${pfx}assets/common.js"></script>
</head>`;
}

function header(pfx, crumbsHtml) {
  const logo = (s) => `<img src="${pfx}assets/logo.png" width="${s}" height="${s}" alt="" style="border-radius:${Math.round(s * 0.28)}px;display:block">`;
  return `<a class="skip" href="#main">Skip to content</a>
<div class="progress" aria-hidden="true"><i id="progress"></i></div>
<div class="dock" id="dock">
  <a class="brand" href="${SITE}/">${logo(28)}RailwayCross</a>
  <nav aria-label="Sections">
    <a href="${SITE}/">Home</a><a href="${SITE}/crossings/">All crossings</a><a href="${SITE}/#how">How it works</a><a href="${SITE}/#faq">FAQ</a>
  </nav>
  <button class="theme-toggle" type="button" data-theme-toggle aria-label="Switch theme"></button>
  <a class="btn btn-brand" href="${APP_URL}">Open the app</a>
</div>
<header class="seo-hero" id="top">
  <div class="wrap">
    <div class="top seo-topbar">
      <a class="brand" href="${SITE}/">${logo(34)}RailwayCross</a>
      <nav aria-label="Primary">
        <a href="${SITE}/">Home</a><a href="${SITE}/crossings/">All crossings</a><a href="${SITE}/#how">How it works</a><a href="${SITE}/#faq">FAQ</a>
      </nav>
      <button class="theme-toggle" type="button" data-theme-toggle aria-label="Switch theme"></button>
      <a class="btn btn-install" href="${SITE}/#install">Install</a>
      <a class="btn btn-white" href="${APP_URL}">Open the app</a>
    </div>
    <div class="seo-hero-in">
      <nav class="crumbs" aria-label="Breadcrumb">${crumbsHtml}</nav>`;
}
function footer(pfx) {
  return `<footer class="seo-foot">
  <div class="wrap">
    <div class="foot">
      <span class="brand"><img src="${pfx}assets/logo.png" width="30" height="30" alt="" style="border-radius:8px;display:block">RailwayCross</span>
      <nav aria-label="Footer">
        <a href="${SITE}/">Home</a><a href="${SITE}/crossings/">All crossings</a><a href="${APP_URL}">Open the app</a>
      </nav>
    </div>
    <p class="safety"><span>RailwayCross helps you plan. It does not keep you safe. Always look, listen and follow the gate, lights and alarms. Gate times shown anywhere on this site are estimates.</span><span>© <span data-year></span> RailwayCross</span></p>
  </div>
</footer>`;
}

/* ---------- per-crossing page ---------- */
function crossingPage(c, all) {
  const pfx = '../../';
  const canonical = SITE + '/crossings/' + c.slug + '/';
  const title = c.display + ' — Train Timings & Gate Status | RailwayCross';
  const desc = ('Check ' + c.display + ' gate status and the best time to cross. ' +
    'Open RailwayCross for live estimates. Always follow the crossing signals.').slice(0, 160);
  /* Per-crossing SEO copy built only from known facts — no invented train times. */
  const placeBits = [
    c.city && c.city + ' area',
    c.district && c.district + ' district',
    c.state,
  ].filter(Boolean);
  const factBits = [
    c.gate_no && 'gate no. ' + c.gate_no,
    c.nearest_station && 'near ' + c.nearest_station + ' station',
    c.line && 'on the ' + c.line + ' line',
  ].filter(Boolean);
  const about1 = c.display + ' is a railway level crossing where road traffic crosses the tracks at grade' +
    (placeBits.length ? ' in the ' + placeBits.join(', ') : '') +
    (factBits.length ? ' (' + factBits.join(', ') + ')' : '') +
    '. When a train approaches, the gates come down and road traffic waits until the train has passed and the gates reopen.';
  const aboutVariants = [
    'Because waits depend entirely on which trains are running that day, there is no fixed daily pattern worth printing here. The useful question is not "when does the gate close?" but "is a train due in the next few minutes?" — and that is exactly what RailwayCross estimates from live train positions.',
    'Printed timings for a crossing like this go stale quickly: a late train can close this gate long after its booked time. Checking live train positions in the app gives you a far better estimate than any static timetable.',
    'If you cross here every day, the pattern that matters is the live one — today\'s trains, today\'s delays. RailwayCross compares published timetables with live positions and works out when each train should reach this crossing, delay included.',
  ];
  const about2 = aboutVariants[hash(c.slug) % aboutVariants.length];
  const facts = FACT_FIELDS.filter(([k]) => c[k])
    .map(([k, label]) => `<div><small>${label}</small><b>${esc(c[k])}</b></div>`).join('\n        ');
  const others = pickOthers(c.slug, all, 8);
  const faqs = [
    ['Is the ' + c.display + ' gate open now?',
     'This page does not show a live status. Open the free RailwayCross app to see estimated gate-open and gate-closed times for ' + c.display + ' based on live train positions. Estimates can be wrong — always follow the gate, lights and alarms at the crossing.'],
    ['What trains pass through ' + c.display + '?',
     'This page does not list train times, because they change with delays every day. The app works out real expected arrival times for the trains that actually pass ' + c.display + ' today, and estimates when this gate will close and reopen.'],
    ['How accurate is the gate closing time?',
     'Train times come from real timetable and live-position data. How long a gate stays down is an estimate — roughly 5 minutes per train. That is why the app marks times with "≈". Never cross against a signal because an app said the gate should be open.'],
    ['Do I need to install or sign up?',
     'No. RailwayCross runs in your phone or desktop browser with no account and nothing to install. Open the app, allow location to find crossings near you within 20 km, and tap ' + c.display + '.'],
  ];
  const jsonLd = [
    { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'RailwayCross', item: SITE + '/' },
      { '@type': 'ListItem', position: 2, name: 'Railway crossings', item: SITE + '/crossings/' },
      { '@type': 'ListItem', position: 3, name: c.display, item: canonical },
    ] },
    { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faqs.map(([q, a]) => ({
      '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a },
    })) },
  ];
  const crumbs = `<a href="${SITE}/">Home</a><span aria-hidden="true">›</span><a href="${SITE}/crossings/">Railway crossings</a><span aria-hidden="true">›</span><span aria-current="page">${esc(c.display)}</span>`;
  const faqHtml = faqs.map(([q, a]) =>
    `      <details><summary>${esc(q)} <span data-icon="chevron" data-size="18"></span></summary><p>${esc(a)}</p></details>`).join('\n');
  const othersHtml = others.length
    ? `<section class="others"><h2>Other crossings near you</h2>
    <ul class="hub-list">${others.map((o) => `\n      <li><a href="${SITE}/crossings/${o.slug}/">${esc(o.display)} <span data-icon="arrow" data-size="17"></span></a></li>`).join('')}\n    </ul></section>` : '';

  return headCommon({ title, desc, canonical, pfx, jsonLd }) + `
<body>
${header(pfx, crumbs)}
    <h1>${esc(c.display)}</h1>
    <p class="seo-lede">Gate status, the best time to cross, and how to check whether the ${esc(c.name)} gate is open right now — live status is in the free RailwayCross app.</p>
    <div class="seo-cta">
      <a class="btn btn-white" href="${APP_URL}" data-icon="globe">Open the app — live status</a>
      <a class="btn btn-line" href="#about" data-icon="clock">Best time to cross</a>
    </div>
    <p class="safety-note"><span data-icon="shield" data-size="18"></span><span>RailwayCross is in beta. Train arrivals and gate times are <strong>estimates</strong> and can be wrong. Always stop at the gate and follow the crossing signals, lights and alarms.</span></p>
    <noscript><p class="beta-fallback" style="color:#fff"><strong>RailwayCross is in beta.</strong> Train data and gate predictions may be inaccurate. Always look and listen, and follow crossing gates, lights, and alarms.</p></noscript>
    </div>
  </div>
</header>
<main class="wrap seo-main" id="main">
  <section aria-labelledby="now">
    <div class="answer-card">
      <div class="a-tx">
        <span class="sample-pill">Live status in the app</span>
        <h2 id="now">Is the ${esc(c.name)} gate open now?</h2>
        <p>This page cannot tell you that safely — gate status changes minute by minute. The RailwayCross app estimates, from live train positions, whether this gate is open, closing or closed, and roughly how long until the next train. Open it before you travel.</p>
      </div>
      <a class="btn btn-brand" href="${APP_URL}" data-icon="play" data-size="18">Check ${esc(c.name)} live</a>
    </div>
    ${facts ? `<div class="facts-grid">\n        ${facts}\n      </div>` : ''}
  </section>

  <section id="about" aria-labelledby="about-h">
    <h2 id="about-h">About ${esc(c.display)}</h2>
    <p class="sec-lede">${esc(about1)}</p>
    <p>${esc(about2)}</p>
  </section>

  <section aria-labelledby="best-h">
    <h2 id="best-h">Best time to cross ${esc(c.name)} — and when to avoid it</h2>
    <p class="sec-lede">There is no permanently “quiet” or “busy” hour at this crossing, because the gate closes whenever a train is due — and trains run late.</p>
    <p>As a rule, expect the longest waits during the morning and evening travel peaks, when train and road traffic are both heaviest, and whenever two trains are booked close together. A single delayed train can also close the gate at an unusual hour, so a printed timetable is a weak guide.</p>
    <p>The reliable check takes ten seconds: <a href="${APP_URL}">open RailwayCross</a> before you leave and look at ${esc(c.name)}. It shows whether the gate is estimated open, closing or closed, roughly how long the next train's wait will be, and — in the planner — which hours today look busiest. If it looks bad, leaving a few minutes earlier or choosing another route can save you the wait. And when you arrive, the gate, lights and alarms always have the final say.</p>
  </section>

  <section aria-labelledby="how-h">
    <h2 id="how-h">How confirmed is the ${esc(c.name)} estimate?</h2>
    <p class="sec-lede">RailwayCross compares published train timetables with live train positions, then works out when each train should reach this crossing — including its current delay.</p>
    <div class="steps3">
      <div class="step3"><span class="n">1</span><h3>Find this crossing</h3><p>Open the app and allow location, or search nearby crossings. Gates within 20 km appear with an estimated status for each.</p></div>
      <div class="step3"><span class="n">2</span><h3>Read the estimate</h3><p>Open, closing or closed — plus minutes until the next train is expected. A gate-down estimate of about 5 minutes per train is included.</p></div>
      <div class="step3"><span class="n">3</span><h3>Still obey the crossing</h3><p>The app helps you plan — leave earlier or take another route. It never overrides the gate, lights or alarms in front of you.</p></div>
    </div>
  </section>

  <section aria-labelledby="faq-h">
    <h2 id="faq-h">${esc(c.display)} — questions</h2>
    <div class="faq-list">
${faqHtml}
    </div>
  </section>

  ${othersHtml}

  <section aria-labelledby="cta-h">
    <div class="cta-band">
      <div class="a-tx">
        <h2 id="cta-h">Check ${esc(c.display)} before you leave</h2>
        <p>Free, no sign-up, nothing to install. Live estimated gate status for this crossing in your browser.</p>
      </div>
      <a class="btn btn-white" href="${APP_URL}" data-icon="globe">Open the app</a>
    </div>
  </section>
</main>
${footer(pfx)}
${dockScript()}
</body>
</html>
`;
}

/* ---------- hub page ---------- */
function hubPage(all) {
  const pfx = '../';
  const canonical = SITE + '/crossings/';
  const title = 'Railway Crossings — Train Timings & Gate Status | RailwayCross';
  const desc = 'Browse railway level crossings and check train timings and estimated gate status for each one. Free in the RailwayCross app — always follow the crossing signals.';
  const sorted = [...all].sort((a, b) => a.display.localeCompare(b.display));
  const jsonLd = { '@context': 'https://schema.org', '@type': 'ItemList', name: 'Railway crossings',
    numberOfItems: sorted.length,
    itemListElement: sorted.map((c, i) => ({ '@type': 'ListItem', position: i + 1, name: c.display, url: SITE + '/crossings/' + c.slug + '/' })) };
  const crumbs = `<a href="${SITE}/">Home</a><span aria-hidden="true">›</span><span aria-current="page">Railway crossings</span>`;
  const items = sorted.map((c) =>
    `      <li><a href="${SITE}/crossings/${c.slug}/">${esc(c.display)} <span data-icon="arrow" data-size="17"></span></a></li>`).join('\n');
  return headCommon({ title, desc, canonical, pfx, jsonLd: [jsonLd] }) + `
<body>
${header(pfx, crumbs)}
    <h1>Railway crossings</h1>
    <p class="seo-lede">Train timings and estimated gate status for ${sorted.length} railway level crossing${sorted.length === 1 ? '' : 's'}. Pick yours — live status is in the free RailwayCross app.</p>
    <div class="seo-cta"><a class="btn btn-white" href="${APP_URL}" data-icon="globe">Open the app</a></div>
    <p class="safety-note"><span data-icon="shield" data-size="18"></span><span>RailwayCross is in beta. All arrival and gate times are <strong>estimates</strong>. Always follow the crossing signals, lights and alarms.</span></p>
    <noscript><p class="beta-fallback" style="color:#fff"><strong>RailwayCross is in beta.</strong> Train data and gate predictions may be inaccurate. Always look and listen, and follow crossing gates, lights, and alarms.</p></noscript>
    </div>
  </div>
</header>
<main class="wrap seo-main" id="main">
  <section aria-labelledby="list-h">
    <h2 id="list-h">All crossings</h2>
    <p class="sec-lede">Each page explains the crossing, the best time to cross it, and how to check its live status. The app shows today's live estimated status — this site never publishes exact location details for a crossing.</p>
    <ul class="hub-list">
${items}
    </ul>
  </section>
  <section aria-labelledby="cta-h">
    <div class="cta-band">
      <div class="a-tx">
        <h2 id="cta-h">Your crossing missing?</h2>
        <p>The app shows gates already on the RailwayCross map and estimates status for gates within 20 km of you.</p>
      </div>
      <a class="btn btn-white" href="${APP_URL}" data-icon="globe">Find my crossing in the app</a>
    </div>
  </section>
</main>
${footer(pfx)}
${dockScript()}
</body>
</html>
`;
}

function blogUrls() {
  const blogDir = join(outRoot, 'blog');
  if (!existsSync(join(blogDir, 'index.html'))) return [];

  const posts = readdirSync(blogDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(entry.name))
    .filter((entry) => existsSync(join(blogDir, entry.name, 'index.html')))
    .map((entry) => entry.name)
    .sort();
  return [SITE + '/blog/', ...posts.map((slug) => SITE + '/blog/' + slug + '/')];
}

/* ---------- main ---------- */
function main() {
  if (!existsSync(csvPath)) {
    console.error('CSV not found: ' + csvPath);
    console.error('Export crossing names from the data_save_railwaycross table (no location columns) into that file first.');
    process.exit(1);
  }
  const rows = parseCsv(readFileSync(csvPath, 'utf8'));
  if (rows.length < 2) { console.error('CSV needs a header row plus at least one crossing.'); process.exit(1); }
  const headerRow = rows[0].map((h) => h.trim().toLowerCase());
  for (const h of headerRow) {
    if (FORBIDDEN.test(h)) {
      console.error('Refusing to run: column "' + h + '" looks like a location/coordinate column.');
      console.error('Re-export the CSV with name columns only — coordinates must never enter these pages.');
      process.exit(1);
    }
  }
  const nameIdx = NAME_ALIASES.map((a) => headerRow.indexOf(a)).find((i) => i >= 0);
  if (nameIdx === undefined) {
    console.error('No name column found. Expected one of: ' + NAME_ALIASES.join(', ') + '. Got: ' + headerRow.join(', '));
    process.exit(1);
  }
  const factIdx = FACT_FIELDS.map(([k]) => headerRow.indexOf(k));
  const usedSlugs = new Set();
  const crossings = [];
  for (const row of rows.slice(1)) {
    const name = (row[nameIdx] || '').trim();
    if (!name) continue;
    const base = slugify(displayName(name)) || ('crossing-' + (hash(name) % 100000));
    let slug = base, n = 2;
    while (usedSlugs.has(slug)) slug = base + '-' + n++;
    usedSlugs.add(slug);
    const c = { name, display: displayName(name), slug };
    FACT_FIELDS.forEach(([k], i) => { if (factIdx[i] >= 0 && (row[factIdx[i]] || '').trim()) c[k] = row[factIdx[i]].trim(); });
    crossings.push(c);
  }
  if (!crossings.length) { console.error('No crossing rows found.'); process.exit(1); }

  const hubDir = join(outRoot, 'crossings');
  mkdirSync(hubDir, { recursive: true });
  writeFileSync(join(hubDir, 'index.html'), hubPage(crossings));
  for (const c of crossings) {
    const dir = join(hubDir, c.slug);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'index.html'), crossingPage(c, crossings));
  }
  const urls = [
    SITE + '/',
    SITE + '/crossings/',
    ...blogUrls(),
    ...crossings.map((c) => SITE + '/crossings/' + c.slug + '/'),
  ];
  const sitemap = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    urls.map((u) => '  <url><loc>' + esc(u) + '</loc></url>').join('\n') + '\n</urlset>\n';
  writeFileSync(join(outRoot, 'sitemap.xml'), sitemap);
  console.log('Generated hub + ' + crossings.length + ' crossing page(s) and sitemap.xml under ' + outRoot);
  for (const c of crossings) console.log('  /crossings/' + c.slug + '/  (' + c.display + ')');
}
main();

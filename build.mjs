// Builds the site: one static page per language from content/<lang>.json + data.json.
//
//   node build.mjs          writes index.html, ru/index.html, ja/index.html, zh/index.html
//
// No dependencies. Every language file must have exactly the shape of content/en.json,
// so a section can never exist in one language and be missing in another.
// Everything is drawn here, at build time: the system drawing and the charts are plain
// SVG and HTML, readable with JavaScript off. site.js only adds part selection, tooltips
// and the copy button.
import {readFileSync, writeFileSync, mkdirSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const read = (f) => JSON.parse(readFileSync(path.join(ROOT, f), 'utf8'));
const data = read('data.json');
/* A short content hash on each asset URL, so a changed file is never served from an old cache. */
const ver = (f) => createHash('sha1').update(readFileSync(path.join(ROOT, f))).digest('hex').slice(0, 8);
const V = {css: ver('assets/site.css'), js: ver('assets/site.js'), fonts: ver('assets/fonts.css')};

const LANGS = {
  en: {dir: '', locale: 'en-US', label: 'EN', og: 'en_US', name: 'Anis Ochilov'},
  ru: {dir: 'ru', locale: 'ru-RU', label: 'RU', og: 'ru_RU', name: 'Анис Очилов'},
  ja: {dir: 'ja', locale: 'ja-JP', label: '日本語', og: 'ja_JP', name: 'オチロフ アニス'},
  zh: {dir: 'zh', locale: 'zh-CN', label: '中文', og: 'zh_CN', name: 'Anis Ochilov'},
};
const ONLY = process.env.LANGS ? process.env.LANGS.split(',') : Object.keys(LANGS);
const content = Object.fromEntries(ONLY.map((l) => [l, read(`content/${l}.json`)]));

/* ── Every language has the same shape as English ───────────────────────── */
function compare(a, b, at) {
  const kind = (v) => (Array.isArray(v) ? 'array' : v === null ? 'null' : typeof v);
  if (kind(a) !== kind(b)) throw new Error(`${at}: ${kind(a)} in en, ${kind(b)} here`);
  if (kind(a) === 'array') {
    if (a.length !== b.length) throw new Error(`${at}: ${a.length} items in en, ${b.length} here`);
    a.forEach((x, i) => compare(x, b[i], `${at}[${i}]`));
  } else if (kind(a) === 'object') {
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
      if (!(k in b)) throw new Error(`${at}.${k}: missing`);
      if (!(k in a)) throw new Error(`${at}.${k}: not in en`);
      compare(a[k], b[k], `${at}.${k}`);
    }
  } else if (kind(a) === 'string' && a.trim() && !b.trim()) {
    throw new Error(`${at}: empty here, filled in en`);
  }
}
for (const l of ONLY) if (l !== 'en') compare(content.en, content[l], l);

/* ── Helpers ───────────────────────────────────────────────────────────── */
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
/* {key} puts in a value; {key:form|forms} puts in the value and the word in the plural form
   that number takes in the page's language (see count below). */
let LOCALE = 'en-US';
const fill = (s, vars) => String(s).replace(/\{(\w+)(?::([^}]+))?\}/g, (all, k, forms) => {
  if (!(k in vars)) return all;
  return forms ? `${vars[k]} ${count(LOCALE, Number(String(vars[k]).replace(/\D/g, '')), forms)}` : vars[k];
});
/* Sofia Sans draws Bulgarian letter shapes unless the text is marked Russian. */
const cyr = (html, lang) => (lang === 'ru' ? html : html.replace(/[\u0400-\u04FF]+(?:[\s\u0400-\u04FF]*[\u0400-\u04FF])?/g, (m) => `<span lang="ru">${m}</span>`));
/* A counted label holds its plural forms split by |, in CLDR order (one, few, many, other),
   e.g. "test|tests" or "тест|теста|тестов|теста"; a label without | never changes. */
const PLURAL_ORDER = ['one', 'two', 'few', 'many', 'other'];
const count = (locale, n, label) => {
  const forms = String(label).split('|');
  if (forms.length === 1) return forms[0];
  const rules = new Intl.PluralRules(locale);
  const used = PLURAL_ORDER.filter((c) => rules.resolvedOptions().pluralCategories.includes(c));
  return forms[Math.min(Math.max(used.indexOf(rules.select(n)), 0), forms.length - 1)];
};
const f1 = (v) => (Math.round(v * 10) / 10).toString();
const totals = {
  tests: data.repos.reduce((n, r) => n + r.tests, 0),
  lines: data.repos.reduce((n, r) => n + r.lines, 0),
  code: data.charts.lines.reduce((n, r) => n + r[1], 0),
};
const href = (from, to) => {
  const up = LANGS[from].dir ? '../' : '';
  return `${up}${LANGS[to].dir ? `${LANGS[to].dir}/` : ''}` || './';
};
const absUrl = (l) => `${data.baseUrl}/${LANGS[l].dir ? `${LANGS[l].dir}/` : ''}`;
const repoUrl = (id) => `${data.contact.github}/${id}`;
const day = (s) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));

/* Part numbers follow the drawing, top layer first. */
const PARTS = data.system.groups.flatMap(([, ids]) => ids);
const NUM = Object.fromEntries(PARTS.map((id, i) => [id, i + 1]));

/* Inline icons, one stroke weight (2) on a 24 grid. */
const ICON = {
  mail: '<path d="M3.5 6.5h17v11h-17z"/><path d="m3.5 7 8.5 6.5L20.5 7"/>',
  copy: '<path d="M8.5 8.5h11v11h-11z"/><path d="M15.5 8.5v-4h-11v11h4"/>',
  arrow: '<path d="M5 12h14"/><path d="m13 6 6 6-6 6"/>',
  down: '<path d="M12 5v14"/><path d="m6 13 6 6 6-6"/>',
  external: '<path d="M7 17 17 7"/><path d="M8.5 7H17v8.5"/>',
  chevron: '<path d="m7 10 5 5 5-5"/>',
  warn: '<path d="M12 3.5 21.5 20h-19z"/><path d="M12 10v4.5"/><path d="M12 17.2v.3"/>',
  linkedin: '<path d="M4.5 9.5v10M4.5 5.5v.5M9.5 19.5v-10M9.5 13.5a4 4 0 0 1 8 0v6"/>',
  github: '<path d="M9 19.5c-4 1.2-4-2-5.5-2.5M14.5 21.5v-3.6a3 3 0 0 0-.9-2.4c2.9-.3 5.9-1.4 5.9-6.4a5 5 0 0 0-1.4-3.5 4.6 4.6 0 0 0-.1-3.5s-1.1-.3-3.6 1.4a12.4 12.4 0 0 0-6.6 0C5.3 1.8 4.2 2.1 4.2 2.1a4.6 4.6 0 0 0-.1 3.5 5 5 0 0 0-1.4 3.5c0 5 3 6.1 5.9 6.4a3 3 0 0 0-.9 2.4v3.6"/>',
};
const icon = (name, cls = 'ico') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${ICON[name]}</svg>`;

/* Step pictures for "How it works", drawn on a 48 grid in the same line as the system drawing. */
const STEP_ART = [
  '<path d="M6 13h36v24H6z"/><path d="m6 14 18 13 18-13"/><path d="M30 8h12M36 2v12"/>',
  '<path d="M9 5h20l8 8v30H9z"/><path d="M29 5v8h8"/><path d="M15 21h16M15 27h16M15 33h10"/><path d="m33 36 8 8" class="r"/><circle cx="30" cy="33" r="5" class="r"/>',
  '<path d="M6 42h36"/><path d="M10 42V30h6v12M21 42V22h6v20M32 42V14h6v28"/><path d="m8 22 10-8 10 4 12-10" class="r"/>',
  '<path d="M12 7h24v36H12z"/><path d="M19 4h10v6H19z"/><path d="m17 20 3 3 5-6M17 31l3 3 5-6" class="r"/><path d="M28 21h4M28 32h4"/>',
  '<path d="m5 24 37-16-8 33-11-9z"/><path d="m23 32-3 9 2-12 20-21"/>',
];

/* ── The system drawing: an exploded axonometric view in three layers ───── */
const ISO = {C: Math.cos(Math.PI * 22 / 180), S: Math.sin(Math.PI * 22 / 180), s: 2.5, ox: 262, oy: 452, W: 110, D: 60};
const Z = {people: 142, services: 72, base: 0};
const pt = (x, y, z) => [ISO.ox + (x - y) * ISO.C * ISO.s, ISO.oy + (x + y) * ISO.S * ISO.s - z * ISO.s];
const pts = (list) => list.map(([a, b]) => `${f1(a)},${f1(b)}`).join(' ');
const pathOf = (list, close = false) => `M${list.map(([a, b]) => `${f1(a)} ${f1(b)}`).join('L')}${close ? 'Z' : ''}`;

function box(x, y, z, w, d, h) {
  return {
    top: [pt(x, y, z + h), pt(x + w, y, z + h), pt(x + w, y + d, z + h), pt(x, y + d, z + h)],
    left: [pt(x, y + d, z + h), pt(x + w, y + d, z + h), pt(x + w, y + d, z), pt(x, y + d, z)],
    right: [pt(x + w, y, z + h), pt(x + w, y + d, z + h), pt(x + w, y + d, z), pt(x + w, y, z)],
    /* face-local points: u across the face, v up (or back, on the top face) */
    onLeft: (u, v) => pt(x + u * w, y + d, z + v * h),
    onRight: (u, v) => pt(x + w, y + u * d, z + v * h),
    onTop: (u, v) => pt(x + u * w, y + v * d, z + h),
    topC: pt(x + w / 2, y + d / 2, z + h),
    botC: pt(x + w / 2, y + d / 2, z),
    midC: pt(x + w / 2, y + d / 2, z + h / 2),
  };
}
const faces = (b, extra = '') => `<polygon class="f-r" points="${pts(b.right)}"/><polygon class="f-l" points="${pts(b.left)}"/><polygon class="f-t" points="${pts(b.top)}"/>${extra}`;
const line = (list) => `<path class="f-d" d="${pathOf(list)}"/>`;

function cylinder(cx, cy, z, r, h, rings = 2) {
  const [X, Yt] = pt(cx, cy, z + h);
  const [, Yb] = pt(cx, cy, z);
  const rx = Math.SQRT2 * r * ISO.C * ISO.s;
  const ry = Math.SQRT2 * r * ISO.S * ISO.s;
  const arc = (Y) => `M${f1(X - rx)} ${f1(Y)}A${f1(rx)} ${f1(ry)} 0 0 0 ${f1(X + rx)} ${f1(Y)}`;
  let out = `<path class="f-l" d="M${f1(X - rx)} ${f1(Yt)}L${f1(X - rx)} ${f1(Yb)}A${f1(rx)} ${f1(ry)} 0 0 0 ${f1(X + rx)} ${f1(Yb)}L${f1(X + rx)} ${f1(Yt)}Z"/>`;
  for (let i = 1; i <= rings; i++) out += `<path class="f-d" d="${arc(Yt + (Yb - Yt) * i / (rings + 1))}"/>`;
  out += `<ellipse class="f-t" cx="${f1(X)}" cy="${f1(Yt)}" rx="${f1(rx)}" ry="${f1(ry)}"/>`;
  out += `<ellipse class="f-d" cx="${f1(X)}" cy="${f1(Yt)}" rx="${f1(rx * 0.55)}" ry="${f1(ry * 0.55)}"/>`;
  return {svg: out, topC: [X, Yt], botC: [X, Yb], midC: [X, (Yt + Yb) / 2]};
}

function drawing(t, num) {
  const out = [];
  const anchors = {};
  const part = (id, inner, anchor) => {
    anchors[id] = anchor;
    out.push(`<g class="pt" data-part="${id}">${inner}</g>`);
  };
  const tray = (z, thick, cls = 'tray') => {
    const b = box(0, 0, z - thick, ISO.W, ISO.D, thick);
    return `<g class="${cls}">${faces(b)}</g>`;
  };

  /* Base layer: the server chassis with the database on it. */
  const chassis = box(0, 0, -9, ISO.W, ISO.D, 9);
  let vents = '';
  for (let i = 0; i < 9; i++) vents += line([chassis.onLeft(0.06 + i * 0.03, 0.3), chassis.onLeft(0.06 + i * 0.03, 0.7)]);
  for (let i = 0; i < 5; i++) vents += line([chassis.onRight(0.12 + i * 0.05, 0.3), chassis.onRight(0.12 + i * 0.05, 0.7)]);
  vents += `<circle class="f-d led" cx="${f1(chassis.onLeft(0.9, 0.5)[0])}" cy="${f1(chassis.onLeft(0.9, 0.5)[1])}" r="2.2"/>`;
  let containers = '';
  for (let i = 0; i < data.system.figures.server.containers; i++) containers += faces(box(4, 4 + i * 5.3, 0, 4.2, 4.2, 4.2));
  part('server', faces(chassis, vents) + `<g class="ctr">${containers}</g>`, chassis.onRight(0.62, 0.55));

  const db = cylinder(58, 34, 0, 14, 28);
  part('db', db.svg, db.topC);

  /* Services layer. */
  out.push(tray(Z.services, 2.4));
  const zS = Z.services;
  const mail = box(10, 6, zS, 20, 14, 9);
  part('mail', faces(mail, line([mail.onTop(0, 1), mail.onTop(0.5, 0.45), mail.onTop(1, 1)])), mail.topC);
  const ai = box(82, 8, zS, 15, 14, 6);
  let pins = '';
  for (let i = 1; i <= 4; i++) pins += line([ai.onLeft(i / 5, 0), ai.onLeft(i / 5, -0.7)]) + line([ai.onRight(i / 5, 0), ai.onRight(i / 5, -0.7)]);
  part('ai', pins + faces(ai, `<polygon class="f-d" points="${pts([ai.onTop(0.25, 0.25), ai.onTop(0.75, 0.25), ai.onTop(0.75, 0.75), ai.onTop(0.25, 0.75)])}"/>`), ai.topC);
  const api = box(42, 16, zS, 30, 24, 15);
  let apiD = '';
  for (let i = 0; i < 3; i++) apiD += line([api.onRight(0.15, 0.25 + i * 0.22), api.onRight(0.85, 0.25 + i * 0.22)]);
  for (let i = 0; i < 2; i++) apiD += line([api.onLeft(0.1, 0.3 + i * 0.3), api.onLeft(0.45, 0.3 + i * 0.3)]);
  part('api', faces(api, apiD), api.topC);
  const tools = box(10, 38, zS, 22, 16, 8);
  part('tools', faces(tools, line([tools.onLeft(0.12, 0.25), tools.onLeft(0.35, 0.6), tools.onLeft(0.55, 0.4), tools.onLeft(0.85, 0.78)])), tools.topC);
  const demand = box(84, 38, zS, 16, 16, 9);
  let bars = '';
  [[0.15, 0.35], [0.42, 0.55], [0.69, 0.8]].forEach(([u, v]) => {
    bars += `<polygon class="f-d fill-ink" points="${pts([demand.onLeft(u, 0.12), demand.onLeft(u + 0.16, 0.12), demand.onLeft(u + 0.16, v), demand.onLeft(u, v)])}"/>`;
  });
  part('demand', faces(demand, bars), demand.topC);

  /* People layer. */
  out.push(tray(Z.people, 2.4));
  const zP = Z.people;
  const kb = box(14, 22, zP, 34, 18, 2);
  const scr = box(14, 18, zP, 34, 3, 22);
  let ui = line([scr.onLeft(0.08, 0.82), scr.onLeft(0.92, 0.82)]);
  [[0.1, 0.62, 0.55], [0.1, 0.45, 0.8], [0.1, 0.28, 0.4]].forEach(([u0, v, u1]) => { ui += line([scr.onLeft(u0, v), scr.onLeft(u1, v)]); });
  ui += `<polygon class="f-d" points="${pts([scr.onLeft(0.06, 0.1), scr.onLeft(0.94, 0.1), scr.onLeft(0.94, 0.92), scr.onLeft(0.06, 0.92)])}"/>`;
  part('web', faces(kb) + faces(scr, ui), scr.topC);
  const phone = box(78, 16, zP, 11, 2.6, 21);
  part('phone', faces(phone, `<polygon class="f-d" points="${pts([phone.onLeft(0.14, 0.1), phone.onLeft(0.86, 0.1), phone.onLeft(0.86, 0.88), phone.onLeft(0.14, 0.88)])}"/>` + line([phone.onLeft(0.3, 0.5), phone.onLeft(0.7, 0.5)]) + line([phone.onLeft(0.3, 0.6), phone.onLeft(0.7, 0.6)])), phone.topC);
  const tg = box(64, 40, zP, 22, 14, 7);
  const tail = `<polygon class="f-l" points="${pts([tg.onLeft(0.12, 0), tg.onLeft(0.34, 0), pt(64 + 22 * 0.06, 40 + 14 + 6, zP)])}"/>`;
  let dots = '';
  [0.3, 0.5, 0.7].forEach((u) => { const [cx, cy] = tg.onTop(u, 0.5); dots += `<ellipse class="f-d fill-ink" cx="${f1(cx)}" cy="${f1(cy)}" rx="2.4" ry="1.3"/>`; });
  part('tg', tail + faces(tg, dots), tg.topC);

  /* Connections: every part reaches the one database, the clients through the server. */
  const ends = {
    web: kb.botC, phone: phone.botC, tg: tg.botC, mail: mail.botC, ai: ai.midC, api: api.botC, tools: tools.botC, demand: demand.botC,
  };
  const targets = {api: api.topC, db: db.topC};
  const edgeSvg = data.system.edges.map(([a, b]) => {
    const from = ends[a];
    const to = a === 'ai' ? api.onRight(0.45, 0.6) : targets[b];
    return `<path class="edge" data-a="${a}" data-b="${b}" d="${pathOf([from, to])}"/>`;
  }).join('');
  out.push(`<g class="edges">${edgeSvg}</g>`);

  /* Callouts: a numbered disc with a short leader, placed where nothing else is. */
  const OFF = {
    web: [-58, -30], phone: [44, -34], tg: [62, 6], api: [8, -44], ai: [54, -16], demand: [56, 16],
    mail: [-56, -14], tools: [-62, 10], db: [-74, -26], server: [64, 30],
  };
  const co = PARTS.map((id) => {
    const [ax, ay] = anchors[id];
    const [dx, dy] = OFF[id];
    const cx = ax + dx;
    const cy = ay + dy;
    const len = Math.hypot(dx, dy);
    const ex = cx - (dx / len) * 13;
    const ey = cy - (dy / len) * 13;
    return `<g class="co" data-part="${id}"><path class="co-l" d="M${f1(ax)} ${f1(ay)}L${f1(ex)} ${f1(ey)}"/><circle class="co-a" cx="${f1(ax)}" cy="${f1(ay)}" r="2.6"/><circle class="co-c" cx="${f1(cx)}" cy="${f1(cy)}" r="13"/><text class="co-t" x="${f1(cx)}" y="${f1(cy)}" dy="0.36em">${num[id]}</text></g>`;
  }).join('');
  out.push(`<g class="callouts">${co}</g>`);

  return `<svg class="sys" viewBox="104 28 432 632" role="img" aria-labelledby="sys-t sys-d">
<title id="sys-t">${esc(t.system.drawingTitle)}</title><desc id="sys-d">${esc(t.system.drawingDesc)}</desc>
${out.join('\n')}
</svg>`;
}

/* ── Charts ──────────────────────────────────────────────────────────── */
function barChart({id, title, sub, rows, max, legend, tableHead, table, nf}) {
  const legendHtml = legend ? `<ul class="legend">${legend.map(([cls, label]) => `<li><span class="key ${cls}" aria-hidden="true"></span>${esc(label)}</li>`).join('')}</ul>` : '';
  return `<figure class="chart" id="${id}">
  <figcaption><h3 class="chart-t">${esc(title)}</h3><p class="chart-s">${esc(sub)}</p></figcaption>
  ${legendHtml}
  <ol class="bars">
    ${rows.map((r) => `<li class="bar-row" data-tip="${esc(r.tip)}"><span class="bar-l">${esc(r.label)}</span><span class="bar-track"><span class="bm ${r.cls || 'g-erp'}" style="--v:${(r.value / max).toFixed(4)}"></span><span class="bar-v">${nf(r.value)}</span></span></li>`).join('\n    ')}
  </ol>
  ${tableView(tableHead, table)}
</figure>`;
}
const tableView = (head, rows) => `<details class="tview"><summary>${esc(head.summary)}</summary><div class="tbl"><table><thead><tr>${head.cols.map((c, i) => `<th scope="col"${i ? ' class="num"' : ''}>${esc(c)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c, i) => (i ? `<td class="num">${esc(c)}</td>` : `<th scope="row">${esc(c)}</th>`)).join('')}</tr>`).join('')}</tbody></table></div></details>`;

function growthChart(t, L, nf) {
  const G = t.specs.charts.growth;
  const fmt = new Intl.DateTimeFormat(L.locale, {day: 'numeric', month: 'short', timeZone: 'UTC'});
  const mon = new Intl.DateTimeFormat(L.locale, {month: 'short', timeZone: 'UTC'});
  const x0 = day('2026-07-20');
  const x1 = day('2026-12-05');
  const yMax = 400;
  let cum = 0;
  const pts2 = data.charts.migrations.map(([d, n]) => {
    cum += n;
    return {d, n, cum, x: (day(d) - x0) / (x1 - x0)};
  });
  const P = [{x: (day('2026-07-27') - x0) / (x1 - x0), cum: 0}, ...pts2];
  const step = [];
  P.forEach((p, i) => {
    if (i) step.push([p.x * 1000, (1 - P[i - 1].cum / yMax) * 400]);
    step.push([p.x * 1000, (1 - p.cum / yMax) * 400]);
  });
  const lineD = pathOf(step);
  const areaD = `${lineD}L${f1(step[step.length - 1][0])} 400L${f1(step[0][0])} 400Z`;
  const last = pts2[pts2.length - 1];
  const ticks = [0, 100, 200, 300, 400];
  const months = ['2026-08-01', '2026-09-01', '2026-10-01', '2026-11-01', '2026-12-01'];
  const monthly = {};
  pts2.forEach((p) => { const k = p.d.slice(0, 7); monthly[k] = (monthly[k] || 0) + p.n; });
  let run = 0;
  const rows = Object.entries(monthly).map(([k, n]) => { run += n; return [new Intl.DateTimeFormat(L.locale, {month: 'long', year: 'numeric', timeZone: 'UTC'}).format(day(`${k}-01`)), nf(n), nf(run)]; });
  const series = pts2.map((p) => [f1(p.x * 100), p.cum, p.n, fmt.format(day(p.d))]);
  return `<figure class="chart chart-wide" id="ch-growth">
  <figcaption><h3 class="chart-t">${esc(G.title)}</h3><p class="chart-s">${esc(G.sub)}</p></figcaption>
  <div class="lc" data-lc='${esc(JSON.stringify(series))}' data-unit="${esc(G.y)}" tabindex="0" aria-label="${esc(G.title)}">
    <div class="lc-y">${ticks.map((v) => `<span style="--y:${v / yMax}">${nf(v)}</span>`).join('')}</div>
    <div class="lc-plot">
      ${ticks.map((v) => `<span class="lc-grid" style="--y:${v / yMax}"></span>`).join('')}
      <svg class="lc-svg" viewBox="0 0 1000 400" preserveAspectRatio="none" aria-hidden="true"><path class="lc-area" d="${areaD}"/><path class="lc-line" d="${lineD}"/></svg>
      <span class="lc-end" style="--x:${f1(last.x * 100)};--y:${last.cum / yMax}"></span>
      <span class="lc-endv" style="--x:${f1(last.x * 100)};--y:${last.cum / yMax}">${nf(last.cum)}</span>
      <span class="lc-cross" hidden></span><span class="lc-dot" hidden></span>
    </div>
    <div class="lc-x">${months.map((m) => `<span style="--x:${f1((day(m) - x0) / (x1 - x0) * 100)}">${esc(mon.format(day(m)))}</span>`).join('')}</div>
  </div>
  ${tableView({summary: t.labels.table, cols: [G.month, G.added, G.total]}, rows)}
</figure>`;
}

function timelineChart(t, L, nf) {
  const T = t.specs.charts.timeline;
  const fmt = new Intl.DateTimeFormat(L.locale, {day: 'numeric', month: 'short', timeZone: 'UTC'});
  const mon = new Intl.DateTimeFormat(L.locale, {month: 'short', timeZone: 'UTC'});
  const [r0, r1] = data.charts.range.map(day);
  const pos = (d) => ((day(d) - r0) / (r1 - r0)) * 100;
  const months = [];
  for (let m = 2; m <= 12; m++) months.push(`2026-${String(m).padStart(2, '0')}-01`);
  const cut = pos(data.charts.cutover);
  const rows = data.charts.timeline.map(([id, a, b, commits, g]) => {
    const left = pos(a);
    const width = Math.max(pos(b) - left, 0.8);
    const tip = `${nf(commits)} ${count(L.locale, commits, t.labels.commits)} · ${T.names[id]} · ${fmt.format(day(a))} – ${fmt.format(day(b))}`;
    return `<li class="tl-row" data-tip="${esc(tip)}"><span class="tl-l">${esc(T.names[id])}</span><span class="tl-track"><span class="tl-bar g-${g}" style="--a:${f1(left)};--w:${f1(width)}"></span><span class="tl-v" style="--a:${f1(left + width)}">${nf(commits)}</span></span></li>`;
  });
  const table = data.charts.timeline.map(([id, a, b, commits]) => [T.names[id], fmt.format(day(a)), fmt.format(day(b)), nf(commits)]);
  return `<figure class="chart chart-wide" id="ch-timeline">
  <figcaption><h3 class="chart-t">${esc(T.title)}</h3><p class="chart-s">${esc(T.sub)}</p></figcaption>
  <ul class="legend"><li><span class="key g-erp" aria-hidden="true"></span>${esc(t.specs.charts.lines.erp)}</li><li><span class="key g-around" aria-hidden="true"></span>${esc(t.specs.charts.lines.around)}</li></ul>
  <div class="tl">
    <div class="tl-axis" aria-hidden="true"><span class="tl-l"></span><span class="tl-track">${months.map((m) => `<span class="tl-m" style="--a:${f1(pos(m))}">${esc(mon.format(day(m)))}</span>`).join('')}</span></div>
    <ol class="tl-rows">${rows.join('')}</ol>
    <div class="tl-ref" aria-hidden="true"><span class="tl-l"></span><span class="tl-track"><span class="tl-cut" style="--a:${f1(cut)}"><span class="tl-cut-t">${esc(T.cutover)} · ${esc(fmt.format(day(data.charts.cutover)))}</span></span></span></div>
  </div>
  ${tableView({summary: t.labels.table, cols: [T.part, T.from, T.to, t.labels.commitsCol]}, table)}
</figure>`;
}

/* ── The page ────────────────────────────────────────────────────────── */
function page(lang) {
  const t = content[lang];
  const L = LANGS[lang];
  LOCALE = L.locale;
  const nf0 = new Intl.NumberFormat(L.locale);
  const nf = (x) => nf0.format(x);
  const pct = new Intl.NumberFormat(L.locale, {style: 'percent', maximumFractionDigits: 1});
  const up = L.dir ? '../' : '';
  const c = data.contact;
  const E = data.erp;
  const figs = (id) => Object.fromEntries(Object.entries(data.system.figures[id]).map(([k, v]) => [k, nf(v)]));

  const person = {
    '@context': 'https://schema.org',
    '@type': 'Person',
    name: 'Anis Ochilov',
    jobTitle: t.cover.role.split(/[·｜]/)[0].trim(),
    url: absUrl(lang),
    image: `${data.baseUrl}/assets/anis-ochilov.jpg`,
    address: {'@type': 'PostalAddress', addressLocality: 'Osaka', addressCountry: 'JP'},
    knowsLanguage: ['en', 'ru', 'zh', 'ja'],
    sameAs: [c.linkedin, c.github],
  };
  const i18n = {copy: t.labels.copy, copied: t.labels.copied};

  const nav = [['system', 'system'], ['how', 'how'], ['specs', 'specs'], ['projects', 'projects'], ['about', 'about'], ['contact', 'contact']];
  const tab = (id, text) => `<div class="tabline"><h2 class="tab" id="${id}-h">${esc(text)}</h2></div>`;
  const disc = (n, cls = '') => `<span class="disc${cls}" aria-hidden="true">${n}</span>`;

  /* ── Top bar ─────────────────────────────────────────────────────────── */
  const top = `
<header class="bar">
  <a class="bar-name" href="#top">${esc(L.name)}</a>
  <nav class="chapters" aria-label="${esc(t.nav.sections)}">
    ${nav.map(([k, id]) => `<a href="#${id}" data-ch="${id}">${esc(t.nav[k])}</a>`).join('\n    ')}
  </nav>
  <nav class="langs" aria-label="${esc(t.nav.lang)}">
    ${Object.keys(LANGS).map((l) => `<a href="${href(lang, l)}" hreflang="${l}" lang="${l}"${l === lang ? ' aria-current="page"' : ''}>${esc(LANGS[l].label)}</a>`).join('')}
  </nav>
</header>`;

  /* ── Cover: who he is, the system, its parts ─────────────────────────── */
  const partRow = (id) => {
    const P = t.system.parts[id];
    const F = figs(id);
    return `<li class="part" data-part="${id}">
        <button type="button" class="part-btn" aria-expanded="true" aria-controls="pd-${id}" data-part="${id}">${disc(NUM[id])}<span class="part-name">${esc(P.name)}</span>${icon('chevron', 'ico chev')}</button>
        <div class="part-d" id="pd-${id}">
          <p>${esc(fill(P.does, F))}</p>
          <dl>
            <div><dt>${esc(t.system.fields.stack)}</dt><dd>${esc(fill(P.stack, F))}</dd></div>
            <div><dt>${esc(t.system.fields.size)}</dt><dd>${esc(fill(P.size, F))}</dd></div>
          </dl>
        </div>
      </li>`;
  };
  const cover = `
<section class="cover" id="system" aria-labelledby="system-h">
  <div class="intro">
    <h1 class="name">${esc(L.name)}</h1>
    ${L.name === 'Anis Ochilov' ? '' : '<p class="name-latin" lang="en">Anis Ochilov</p>'}
    <p class="role">${esc(t.cover.role)}</p>
    <p class="claim">${esc(t.cover.claim)}</p>
    <p class="status">${esc(t.cover.status)}</p>
    <div class="intro-foot">
      <figure class="portrait">
        <img src="${up}assets/anis-ochilov-portrait.jpg" width="640" height="800" alt="${esc(t.cover.photoAlt)}" fetchpriority="high">
        <svg class="fig-co" viewBox="0 0 52 52" aria-hidden="true" focusable="false"><path class="co-l" d="M36 16L15 37"/><circle class="co-a" cx="15" cy="37" r="2.6"/><circle class="co-c" cx="36" cy="16" r="13"/><text class="co-t" x="36" y="16" dy="0.35em">A</text></svg>
        <figcaption><span class="disc disc-sm" aria-hidden="true">A</span><span>${esc(t.cover.photoCaption)}</span></figcaption>
      </figure>
      <div class="actions">
        <a class="btn btn-accent" href="mailto:${esc(c.email)}">${icon('mail')}<span>${esc(t.cover.email)}</span></a>
        <button class="btn btn-line js-copy" type="button" data-copy="${esc(c.email)}" hidden>${icon('copy')}<span>${esc(t.labels.copy)}</span></button>
        <ul class="socials">
          <li><a href="${esc(c.github)}">${icon('github')}<span>GitHub</span></a></li>
          <li><a href="${esc(c.linkedin)}">${icon('linkedin')}<span>LinkedIn</span></a></li>
        </ul>
      </div>
    </div>
  </div>
  <div class="plate">
    ${drawing(t, NUM)}
  </div>
  <div class="plist">
    <h2 class="plist-h" id="system-h">${esc(t.system.heading)}</h2>
    <p class="hint">${esc(t.system.hint)}</p>
    ${data.system.groups.map(([g, ids]) => `<h3 class="grp">${esc(t.system.layers[g])}</h3>
    <ol class="parts" start="${NUM[ids[0]]}">
      ${ids.map(partRow).join('\n      ')}
    </ol>`).join('\n    ')}
    <p class="note">${esc(t.system.note)}</p>
  </div>
</section>`;

  /* ── How it works ────────────────────────────────────────────────────── */
  const how = `
<section class="sec" id="how" aria-labelledby="how-h">
  ${tab('how', t.how.heading)}
  <p class="lede">${esc(t.how.intro)}</p>
  <ol class="steps">
    ${t.how.steps.map((s, i) => `<li class="step">
      <div class="step-top">${disc(i + 1, ' disc-ink')}<svg class="step-art" viewBox="0 0 48 48" aria-hidden="true" focusable="false">${STEP_ART[i]}</svg></div>
      <h3>${esc(s.name)}</h3>
      <p>${esc(s.text)}</p>
      <p class="uses"><span class="sr">${esc(t.labels.uses)}:</span>${data.how[i].map((id) => `<span class="use">${disc(NUM[id], ' disc-sm')}${esc(t.system.parts[id].name)}</span>`).join('')}</p>
    </li>`).join('\n    ')}
  </ol>
</section>`;

  /* ── Specifications and charts ───────────────────────────────────────── */
  const SV = {
    migrations: nf(E.migrations), sqlLines: nf(E.sqlLines), modules: nf(E.modules), jobs: nf(E.jobs), capabilities: nf(E.capabilities),
    containers: nf(E.containers), timers: nf(E.timers), testFiles: nf(E.testFiles), testLines: nf(E.testLines), code: nf(totals.code), repos: nf(E.repos), commits: nf(E.commits),
  };
  const CH = t.specs.charts;
  const linesMax = Math.max(...data.charts.lines.map((r) => r[1]));
  const lines = barChart({
    id: 'ch-lines', title: CH.lines.title, sub: CH.lines.sub, nf, max: linesMax,
    legend: [['g-erp', CH.lines.erp], ['g-around', CH.lines.around]],
    rows: data.charts.lines.map(([id, v, g]) => ({label: CH.lines.names[id], value: v, cls: `g-${g}`, tip: `${nf(v)} ${count(L.locale, v, t.labels.lines)} · ${pct.format(v / totals.code)} · ${CH.lines.names[id]}`})),
    tableHead: {summary: t.labels.table, cols: [CH.lines.part, t.labels.linesCol]},
    table: data.charts.lines.map(([id, v]) => [CH.lines.names[id], nf(v)]),
  });
  const modules = barChart({
    id: 'ch-modules', title: CH.modules.title, sub: CH.modules.sub, nf, max: data.charts.modules[0][1],
    rows: data.charts.modules.map(([id, v]) => ({label: CH.modules.names[id], value: v, tip: `${nf(v)} · ${pct.format(v / E.modules)} · ${CH.modules.names[id]}`})),
    tableHead: {summary: t.labels.table, cols: [CH.modules.area, CH.modules.count]},
    table: data.charts.modules.map(([id, v]) => [CH.modules.names[id], nf(v)]),
  });
  const jobs = barChart({
    id: 'ch-jobs', title: CH.jobs.title, sub: CH.jobs.sub, nf, max: Math.max(...data.charts.jobs.map((r) => r[1])),
    rows: data.charts.jobs.map(([id, v]) => ({label: CH.jobs.names[id], value: v, tip: `${nf(v)} · ${CH.jobs.names[id]}`})),
    tableHead: {summary: t.labels.table, cols: [CH.jobs.cadence, CH.jobs.count]},
    table: data.charts.jobs.map(([id, v]) => [CH.jobs.names[id], nf(v)]),
  });
  const specs = `
<section class="sec" id="specs" aria-labelledby="specs-h">
  ${tab('specs', t.specs.heading)}
  <p class="lede">${esc(t.specs.intro)}</p>
  <dl class="spec">
    ${t.specs.rows.map((r) => `<div><dt>${esc(r.k)}</dt><dd>${esc(fill(r.v, SV))}</dd></div>`).join('\n    ')}
  </dl>
  <div class="charts">
    ${growthChart(t, L, nf)}
    ${lines}
    ${modules}
    ${jobs}
    ${timelineChart(t, L, nf)}
  </div>
</section>`;

  /* ── Safety rules ────────────────────────────────────────────────────── */
  const safety = `
<section class="sec" id="safety" aria-labelledby="safety-h">
  <div class="caution">
    <div class="caution-h">${icon('warn', 'ico warn')}<h2 id="safety-h">${esc(t.safety.heading)}</h2></div>
    <p class="caution-i">${esc(t.safety.intro)}</p>
    <ul class="rules">${t.safety.rules.map((r) => `<li><h3>${esc(r.name)}</h3><p>${esc(r.text)}</p></li>`).join('')}</ul>
  </div>
</section>`;

  /* ── Projects ────────────────────────────────────────────────────────── */
  const PJ = t.projects;
  const projects = `
<section class="sec" id="projects" aria-labelledby="projects-h">
  ${tab('projects', PJ.heading)}
  <p class="lede">${esc(PJ.intro)}</p>
  <ul class="catalog">
    ${data.repos.map((r) => {
      const R = PJ.repos[r.id];
      return `<li class="item">
      <h3 class="item-t"><a href="${repoUrl(r.id)}">${esc(R.title)}</a></h3>
      <p class="item-id"><span class="mono">${esc(r.id)}</span></p>
      <ol class="flow" aria-label="${esc(R.title)}">${R.flow.map((f, i) => `<li class="${i === 1 ? 'flow-key' : ''}">${esc(f)}</li>`).join(`<li class="flow-arrow" aria-hidden="true">${icon('down')}</li>`)}</ol>
      <p class="item-x">${esc(R.text)}</p>
      <ul class="pills">${r.stack.split(/\s*·\s*/).map((s) => `<li>${esc(s)}</li>`).join('')}</ul>
      <p class="item-m"><span><b>${nf(r.tests)}</b> ${esc(count(L.locale, r.tests, t.labels.tests))}${r.id === 'elt-warehouse' ? ` ${esc(fill(PJ.dataTests, {n: nf(data.dataTests)}))}` : ''}</span><span><b>${nf(r.lines)}</b> ${esc(count(L.locale, r.lines, t.labels.lines))}</span></p>
      <a class="item-go" href="${repoUrl(r.id)}">${esc(t.labels.openRepo)}${icon('external')}</a>
    </li>`;
    }).join('\n    ')}
    <li class="item item-others">
      <h3 class="item-t">${esc(PJ.othersHeading)}</h3>
      <ul class="others">${PJ.others.map((o) => `<li><h4>${esc(o.name)}</h4><p>${esc(o.text)}</p></li>`).join('')}</ul>
    </li>
  </ul>
</section>`;

  /* ── About ───────────────────────────────────────────────────────────── */
  const A = t.about;
  const about = `
<section class="sec" id="about" aria-labelledby="about-h">
  ${tab('about', A.heading)}
  <div class="about">
    <div class="about-text">${A.paras.map((p) => `<p>${esc(p)}</p>`).join('')}<p class="small">${esc(A.role)}</p></div>
    <div class="about-side">
      <div><h3 class="mini">${esc(A.langsHeading)}</h3><ul class="plain">${A.langs.map((x) => `<li>${cyr(esc(x), lang)}</li>`).join('')}</ul></div>
      <div><h3 class="mini">${esc(A.eduHeading)}</h3><ul class="plain">${A.edu.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>
    </div>
  </div>
  <h3 class="sub">${esc(A.jobsHeading)}</h3>
  <ol class="history">
    ${A.jobs.map((j, i) => `<li><p class="h-when">${esc(j.when)}</p><div><h4>${esc(j.title)}</h4><p>${esc(j.org)}</p>${(data.jobStacks[i] || []).length ? `<ul class="pills">${data.jobStacks[i].map((s) => `<li>${esc(s)}</li>`).join('')}</ul>` : ''}</div></li>`).join('\n    ')}
  </ol>
  <h3 class="sub">${esc(A.approachHeading)}</h3>
  <ol class="approach">${A.approach.map((a, i) => `<li>${disc(i + 1, ' disc-ink')}<div><h4>${esc(a.name)}</h4><p>${esc(a.text)}</p></div></li>`).join('')}</ol>
</section>`;

  /* ── What I bring, and 2027 ──────────────────────────────────────────── */
  const K = t.skills;
  const skills = `
<section class="sec" id="skills" aria-labelledby="skills-h">
  ${tab('skills', K.heading)}
  <p class="lede">${esc(K.intro)}</p>
  <ul class="features">
    ${K.items.map((s) => `<li>
      <h3>${esc(s.name)}</h3>
      <p>${esc(s.text)}</p>
      <p class="proof"><span class="mini-l">${esc(K.proofLabel)}</span> ${s.proof ? esc(s.proof) : `<span class="blank">${esc(K.noProof)}</span>`}</p>
    </li>`).join('\n    ')}
  </ul>
</section>`;

  const N = t.next;
  const next = `
<section class="sec" id="next" aria-labelledby="next-h">
  ${tab('next', N.heading)}
  <p class="lede">${esc(N.intro)}</p>
  <ol class="plan">
    ${N.items.map((x) => `<li>
      <p class="h-when">${esc(x.when)}</p>
      <div>
        <h3>${esc(x.name)}</h3>
        <p>${esc(x.text)}</p>
        <p class="small"><span class="mini-l">${esc(N.baseLabel)}</span> ${esc(x.base)}</p>
      </div>
      <span class="blank">${esc(N.pending)}</span>
    </li>`).join('\n    ')}
  </ol>
  <h3 class="sub">${esc(N.certsHeading)}</h3>
  <ul class="certs">${N.certs.map((x) => `<li><span>${esc(x.name)}</span><span class="small">${esc(x.when)}</span></li>`).join('')}</ul>
</section>`;

  /* ── Back cover: contact ─────────────────────────────────────────────── */
  const C = t.contact;
  const contact = `
<section class="back" id="contact" aria-labelledby="contact-h">
  <div class="back-in">
    <h2 id="contact-h">${esc(C.heading)}</h2>
    <p class="back-t">${esc(C.text)}</p>
    <div class="actions">
      <a class="btn btn-white" href="mailto:${esc(c.email)}">${icon('mail')}<span>${esc(t.cover.email)}</span></a>
      <button class="btn btn-outline js-copy" type="button" data-copy="${esc(c.email)}" hidden>${icon('copy')}<span>${esc(t.labels.copy)}</span></button>
    </div>
    <p class="addr">${esc(c.email)}</p>
    <p class="back-s">${esc(C.where)}</p>
    <p class="back-s">${esc(C.resume)}</p>
  </div>
  <footer class="foot"><p>${esc(t.footer)}</p><ul class="socials">
    <li><a href="${esc(c.github)}">${icon('github')}<span>GitHub</span></a></li>
    <li><a href="${esc(c.linkedin)}">${icon('linkedin')}<span>LinkedIn</span></a></li>
  </ul></footer>
</section>`;

  return `<!DOCTYPE html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(t.meta.title)}</title>
<meta name="description" content="${esc(t.meta.description)}">
<link rel="canonical" href="${absUrl(lang)}">
${Object.keys(LANGS).map((l) => `<link rel="alternate" hreflang="${l}" href="${absUrl(l)}">`).join('\n')}
<link rel="alternate" hreflang="x-default" href="${absUrl('en')}">
<meta property="og:type" content="profile">
<meta property="og:title" content="${esc(t.meta.title)}">
<meta property="og:description" content="${esc(t.meta.description)}">
<meta property="og:url" content="${absUrl(lang)}">
<meta property="og:image" content="${data.baseUrl}/assets/anis-ochilov.jpg">
<meta property="og:locale" content="${L.og}">
<meta name="theme-color" content="#d97757">
<link rel="icon" href="${up}assets/favicon.svg" type="image/svg+xml">
<link rel="preload" href="${up}assets/fonts/sofia-sans-400-800-latin.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${up}assets/fonts.css?v=${V.fonts}">
<link rel="stylesheet" href="${up}assets/site.css?v=${V.css}">
<script>document.documentElement.classList.add('js')</script>
<script type="module" src="${up}assets/site.js?v=${V.js}"></script>
<script type="application/ld+json">${JSON.stringify(person).replace(/</g, '\\u003c')}</script>
</head>
<body id="top">
<a class="skip" href="#main">${esc(t.nav.skip)}</a>
${top}
<main id="main">
${cover}
${how}
${specs}
${safety}
${projects}
${about}
${skills}
${next}
</main>
${contact}
<script type="application/json" id="i18n">${JSON.stringify(i18n).replace(/</g, '\\u003c')}</script>
</body>
</html>
`;
}

for (const lang of ONLY) {
  const dir = path.join(ROOT, LANGS[lang].dir);
  mkdirSync(dir, {recursive: true});
  writeFileSync(path.join(dir, 'index.html'), page(lang));
}
console.log(`built ${ONLY.length} pages · parts: ${PARTS.length}, repos: ${data.repos.length}, tests: ${totals.tests} + ${data.dataTests} data, system code lines: ${totals.code}`);

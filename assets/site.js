// Small enhancements on a page that already works without JavaScript:
// part selection in the system drawing, chart tooltips, the copy button, the current chapter.
const i18n = JSON.parse(document.getElementById('i18n')?.textContent || '{}');
const reduce = matchMedia('(prefers-reduced-motion: reduce)');

/* ── Names of parts: select a part, light its connections ──────────────── */
const svg = document.querySelector('.sys');
const buttons = [...document.querySelectorAll('.part-btn')];
if (svg && buttons.length) {
  const edges = [...svg.querySelectorAll('.edge')];
  const neighbours = (id) => {
    const set = new Set([id, 'server']);
    edges.forEach((e) => { if (e.dataset.a === id) set.add(e.dataset.b); if (e.dataset.b === id) set.add(e.dataset.a); });
    if (id === 'server') buttons.forEach((b) => set.add(b.dataset.part));
    return set;
  };
  const select = (id, focus = false) => {
    const near = neighbours(id);
    svg.querySelectorAll('.pt, .co').forEach((g) => {
      g.classList.toggle('is-sel', g.dataset.part === id);
      g.classList.toggle('is-dim', !near.has(g.dataset.part));
    });
    edges.forEach((e) => {
      const on = e.dataset.a === id || e.dataset.b === id || id === 'server';
      e.classList.toggle('is-on', on && id !== 'server');
      e.classList.toggle('is-off', !on);
    });
    buttons.forEach((b) => {
      const sel = b.dataset.part === id;
      b.setAttribute('aria-expanded', String(sel));
      b.closest('.part').classList.toggle('is-sel', sel);
      document.getElementById(b.getAttribute('aria-controls')).hidden = !sel;
      if (sel && focus) b.focus();
    });
  };
  buttons.forEach((b, i) => {
    b.addEventListener('click', () => select(b.dataset.part));
    b.addEventListener('keydown', (ev) => {
      const step = {ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1}[ev.key];
      if (!step) return;
      ev.preventDefault();
      const next = buttons[(i + step + buttons.length) % buttons.length];
      select(next.dataset.part, true);
    });
  });
  svg.addEventListener('click', (ev) => {
    const g = ev.target.closest('[data-part]');
    if (g) select(g.dataset.part);
  });
  select('db');
}

/* ── Tooltips: one floating label for every chart mark ─────────────────── */
const tip = document.createElement('div');
tip.className = 'tip';
tip.hidden = true;
document.body.append(tip);
const showTip = (lead, rest, x, y) => {
  tip.replaceChildren();
  const b = document.createElement('b');
  b.textContent = lead;
  tip.append(b, document.createTextNode(rest));
  tip.hidden = false;
  const w = tip.offsetWidth;
  const h = tip.offsetHeight;
  tip.style.left = `${Math.min(Math.max(8, x + 14), innerWidth - w - 8)}px`;
  tip.style.top = `${y - h - 14 < 8 ? y + 18 : y - h - 14}px`;
};
const hideTip = () => { tip.hidden = true; };
document.querySelectorAll('[data-tip]').forEach((el) => {
  el.addEventListener('pointermove', (ev) => {
    if (ev.pointerType === 'touch') return;
    const [lead, ...rest] = el.dataset.tip.split(' · ');
    showTip(lead, rest.join(' · '), ev.clientX, ev.clientY);
  });
  el.addEventListener('pointerleave', hideTip);
});

/* ── Line chart: a crosshair that snaps to the nearest day ─────────────── */
document.querySelectorAll('[data-lc]').forEach((lc) => {
  const series = JSON.parse(lc.dataset.lc);
  const unit = lc.dataset.unit;
  const plot = lc.querySelector('.lc-plot');
  const cross = lc.querySelector('.lc-cross');
  const dot = lc.querySelector('.lc-dot');
  const max = 400;
  let at = series.length - 1;
  const show = (i, pointer) => {
    at = i;
    const [x, cum, n, label] = series[i];
    cross.hidden = false;
    dot.hidden = false;
    cross.style.setProperty('--x', x);
    dot.style.setProperty('--x', x);
    dot.style.setProperty('--y', cum / max);
    const r = plot.getBoundingClientRect();
    const px = r.left + (r.width * x) / 100;
    const py = pointer ? pointer.clientY : r.bottom - (r.height * cum) / max;
    showTip(`${cum} ${unit}`, `${label} · +${n}`, px, py);
  };
  const hide = () => { cross.hidden = true; dot.hidden = true; hideTip(); };
  plot.addEventListener('pointermove', (ev) => {
    const r = plot.getBoundingClientRect();
    const x = ((ev.clientX - r.left) / r.width) * 100;
    let best = 0;
    series.forEach((p, i) => { if (Math.abs(p[0] - x) < Math.abs(series[best][0] - x)) best = i; });
    show(best, ev);
  });
  plot.addEventListener('pointerleave', hide);
  lc.addEventListener('focus', () => show(at));
  lc.addEventListener('blur', hide);
  lc.addEventListener('keydown', (ev) => {
    const step = {ArrowRight: 1, ArrowLeft: -1, Home: -series.length, End: series.length}[ev.key];
    if (!step) return;
    ev.preventDefault();
    show(Math.min(series.length - 1, Math.max(0, at + step)));
  });
});

/* ── Copy address ──────────────────────────────────────────────────────── */
document.querySelectorAll('.js-copy').forEach((btn) => {
  if (!navigator.clipboard) return;
  btn.hidden = false;
  const label = btn.querySelector('span');
  btn.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(btn.dataset.copy);
      label.textContent = i18n.copied;
      setTimeout(() => { label.textContent = i18n.copy; }, 1800);
    } catch { /* the address is printed next to the button */ }
  });
});

/* ── Current chapter in the top bar ────────────────────────────────────── */
const links = new Map([...document.querySelectorAll('.chapters a')].map((a) => [a.dataset.ch, a]));
if ('IntersectionObserver' in window && links.size) {
  const io = new IntersectionObserver((entries) => {
    entries.forEach((en) => {
      if (!en.isIntersecting) return;
      links.forEach((a, id) => (id === en.target.id ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current')));
    });
  }, {rootMargin: '-45% 0px -50% 0px'});
  links.forEach((_, id) => { const s = document.getElementById(id); if (s) io.observe(s); });
}
void reduce;

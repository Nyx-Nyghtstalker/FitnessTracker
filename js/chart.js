// Small hand-drawn SVG line chart (no library, works offline; see D-020).
// One y-axis, a shaded goal band, an optional dashed reference line (start),
// dots for single readings and a 2px line for the main series. Tap or drag
// across it to read any day; the readout sits above the chart as text.
import { addDays, parseDate } from './dates.js';

const NS = 'http://www.w3.org/2000/svg';
const s = (tag, attrs = {}, ...kids) => {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null) el.setAttribute(k, String(v));
  for (const c of kids.flat()) if (c) el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return el;
};

export const dayIndex = (from, date) => Math.round((parseDate(date) - parseDate(from)) / 86400000);

// Y range that covers the data, the goal band and the reference line, padded,
// with round tick values.
export function yDomain(values, extra = [], minSpan = 4) {
  const all = [...values, ...extra].filter((v) => typeof v === 'number' && Number.isFinite(v));
  if (!all.length) return { lo: 0, hi: 1, ticks: [0, 1] };
  let lo = Math.min(...all), hi = Math.max(...all);
  if (hi - lo < minSpan) { const mid = (hi + lo) / 2; lo = mid - minSpan / 2; hi = mid + minSpan / 2; }
  const step = niceStep((hi - lo) / 4);
  lo = Math.floor((lo - step * 0.25) / step) * step;
  hi = Math.ceil((hi + step * 0.25) / step) * step;
  const ticks = [];
  for (let v = lo; v <= hi + 1e-9; v += step) ticks.push(Math.round(v * 100) / 100);
  return { lo, hi, ticks };
}

export function niceStep(raw) {
  const p = 10 ** Math.floor(Math.log10(raw));
  const f = raw / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
}

const shortDate = (d) => parseDate(d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

// opts: {
//   from, to: 'YYYY-MM-DD' x range (inclusive)
//   dots: [{ date, value }]            single readings (several a day allowed)
//   line: [{ date, value|null }]       main series; null = gap
//   band: { min, max, label }          goal band (shaded)
//   ref:  { value, label }             dashed reference line
//   fit: 'all' (default) | 'data'     'data' zooms the y-axis to the readings in view;
//                                      a band or ref outside it gets a label at the edge
//   unit: 'lb', digits: 1, height: 200, label: 'Weight'
//   describe(date) -> string           readout text for a tapped day
// }
// Returns { el, readout } (readout is a <p> to place above the chart).
export function lineChart(opts) {
  const W = 343, H = opts.height || 200;
  const m = { top: 10, right: 12, bottom: 24, left: 38 };
  const pw = W - m.left - m.right, ph = H - m.top - m.bottom;
  const span = Math.max(1, dayIndex(opts.from, opts.to));
  const inView = (p) => p.value != null && p.date >= opts.from && p.date <= opts.to;
  const values = [...(opts.dots || []), ...(opts.line || [])].filter(inView).map((d) => d.value);
  const extra = [opts.band?.min, opts.band?.max, opts.ref?.value];
  const fitData = opts.fit === 'data' && values.length > 0;
  const { lo, hi, ticks } = yDomain(values, fitData ? [] : extra, opts.minSpan || 4);
  const x = (date) => m.left + (dayIndex(opts.from, date) / span) * pw;
  const y = (v) => m.top + (1 - (v - lo) / (hi - lo)) * ph;
  const fmt = (v) => v.toLocaleString(undefined, { maximumFractionDigits: opts.digits ?? 1 });

  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img', 'aria-label': opts.ariaLabel || opts.label || 'Chart' });

  // grid + y labels (recessive)
  for (const t of ticks) {
    svg.append(s('line', { x1: m.left, x2: W - m.right, y1: y(t), y2: y(t), class: 'grid' }));
    svg.append(s('text', { x: m.left - 6, y: y(t) + 4, class: 'axis', 'text-anchor': 'end' }, fmt(t)));
  }
  // A band or reference line outside a zoomed chart becomes a label at that edge.
  const edge = { top: [], bottom: [] };
  // goal band (clipped to the chart)
  if (opts.band) {
    const label = opts.band.label || `Goal ${fmt(opts.band.min)}–${fmt(opts.band.max)}`;
    if (opts.band.max < lo) edge.bottom.push(`${label} ↓`);
    else if (opts.band.min > hi) edge.top.push(`${label} ↑`);
    else {
      const top = y(Math.min(hi, opts.band.max)), bot = y(Math.max(lo, opts.band.min));
      svg.append(s('rect', { x: m.left, y: top, width: pw, height: Math.max(1, bot - top), class: 'band' }));
      svg.append(s('text', { x: W - m.right - 4, y: top + 13, class: 'band-label', 'text-anchor': 'end' }, label));
    }
  }
  // reference line (start)
  if (opts.ref) {
    const label = opts.ref.label || `Start ${fmt(opts.ref.value)}`;
    if (opts.ref.value > hi) edge.top.push(`${label} ↑`);
    else if (opts.ref.value < lo) edge.bottom.push(`${label} ↓`);
    else {
      svg.append(s('line', { x1: m.left, x2: W - m.right, y1: y(opts.ref.value), y2: y(opts.ref.value), class: 'ref' }));
      svg.append(s('text', { x: m.left + 4, y: y(opts.ref.value) - 4, class: 'ref-label' }, label));
    }
  }
  if (edge.top.length) svg.append(s('text', { x: W - m.right - 4, y: m.top + 11, class: 'edge-label', 'data-edge': 'top', 'text-anchor': 'end' }, edge.top.join(' · ')));
  if (edge.bottom.length) svg.append(s('text', { x: W - m.right - 4, y: m.top + ph - 5, class: 'edge-label', 'data-edge': 'bottom', 'text-anchor': 'end' }, edge.bottom.join(' · ')));
  // x labels: first, middle, last
  const xTicks = span >= 2 ? [opts.from, addDays(opts.from, Math.round(span / 2)), opts.to] : [opts.from, opts.to];
  xTicks.forEach((d, i) => svg.append(s('text', {
    x: x(d), y: H - 6, class: 'axis', 'text-anchor': i === 0 ? 'start' : i === xTicks.length - 1 ? 'end' : 'middle',
  }, shortDate(d))));

  // dots (single readings), under the line
  const dotsG = s('g', { class: 'dots' });
  for (const d of opts.dots || []) {
    if (d.date < opts.from || d.date > opts.to) continue;
    dotsG.append(s('circle', { cx: x(d.date), cy: y(d.value), r: 4 }));
  }
  svg.append(dotsG);
  // main line, broken where there is no value
  const segs = [];
  let cur = [];
  for (const p of opts.line || []) {
    if (p.value == null || p.date < opts.from || p.date > opts.to) { if (cur.length) segs.push(cur); cur = []; continue; }
    cur.push(p);
  }
  if (cur.length) segs.push(cur);
  for (const seg of segs) {
    if (seg.length === 1) svg.append(s('circle', { cx: x(seg[0].date), cy: y(seg[0].value), r: 3, class: 'line-dot' }));
    else svg.append(s('path', { class: 'line', d: seg.map((p, i) => `${i ? 'L' : 'M'}${x(p.date).toFixed(1)},${y(p.value).toFixed(1)}`).join('') }));
  }
  // end marker on the latest line value
  const lastLine = [...(opts.line || [])].reverse().find((p) => p.value != null && p.date >= opts.from && p.date <= opts.to);
  if (lastLine) svg.append(s('circle', { cx: x(lastLine.date), cy: y(lastLine.value), r: 5, class: 'end-dot' }));

  // tap / drag readout
  const cross = s('line', { y1: m.top, y2: m.top + ph, class: 'cross', visibility: 'hidden' });
  svg.append(cross);
  const readout = document.createElement('p');
  readout.className = 'chart-readout muted';
  readout.setAttribute('aria-live', 'polite');
  const resting = () => { readout.textContent = opts.describe?.(null) || '\u00a0'; cross.setAttribute('visibility', 'hidden'); };
  resting();
  const pick = (ev) => {
    const r = svg.getBoundingClientRect();
    const px = ((ev.clientX - r.left) / r.width) * W;
    const i = Math.max(0, Math.min(span, Math.round(((px - m.left) / pw) * span)));
    const date = addDays(opts.from, i);
    cross.setAttribute('x1', x(date));
    cross.setAttribute('x2', x(date));
    cross.setAttribute('visibility', 'visible');
    readout.textContent = opts.describe?.(date) || shortDate(date);
  };
  svg.addEventListener('pointerdown', (ev) => { try { svg.setPointerCapture(ev.pointerId); } catch { /* fine without */ } pick(ev); });
  svg.addEventListener('pointermove', (ev) => { if (ev.buttons || ev.pointerType === 'mouse') pick(ev); });
  svg.addEventListener('pointerleave', (ev) => { if (ev.pointerType === 'mouse') resting(); });
  return { el: svg, readout, resting };
}

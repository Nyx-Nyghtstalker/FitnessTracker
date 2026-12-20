// Body tab: weigh-ins with a 7-day average chart, waist every 2 weeks, the
// 4-week check-in card, and progress photos. Neutral wording throughout: a gain
// is shown plainly like any other number, nothing is ever red.
import { h, fill } from './dom.js';
import * as B from './body.js';
import * as P from './photos.js';
import { recentAverage } from './meals.js';
import { addDays, parseDate } from './dates.js';
import { lineChart } from './chart.js';
import { monthSummary } from './summary.js';

const fmtDay = (d) => parseDate(d).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
const fmtShort = (d) => parseDate(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
const n1 = (v) => v.toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const n2 = (v) => v.toLocaleString(undefined, { maximumFractionDigits: 2 });
const kcal = (v) => v.toLocaleString();

const RANGES = [{ id: '4w', label: '4 weeks', days: 28 }, { id: '3m', label: '3 months', days: 91 }, { id: 'all', label: 'All' }];
let weightRange = '3m'; // remembered while the app is open
let showGoalRange = false; // weight chart: zoomed to the data unless this is on (v0.4.1)

// ctx: { getData(), update(fn), today, toast(msg, action) }
export function renderBody(app, ctx) {
  const wrap = h('div');
  app.append(wrap);
  // Seeing the card here counts as having seen this 4-week check-in (Today stops showing its line).
  if (B.checkDue(ctx.getData(), ctx.today)) ctx.update((d) => B.markCheckSeen(d, ctx.today));
  const draw = () => {
    const data = ctx.getData();
    // Redrawing must never clear something half-typed in another box (v0.4.1 fix):
    // keep every text/date box's value and put it back after the redraw.
    const typed = new Map([...wrap.querySelectorAll('input[id]')].map((el) => [el.id, el.value]));
    const focused = document.activeElement?.id;
    fill(wrap,
      h('header', { class: 'page-head' }, h('h1', {}, 'Body'),
        h('p', { class: 'muted' }, 'Weigh in 3–4 times a week, after waking. The 7-day average is the number to watch; single days bounce around.')),
      checkCard(data, ctx.today),
      weightPanel(ctx, data, draw),
      waistPanel(ctx, data, draw),
      monthCard(data, ctx.today),
      photosLink(),
    );
    for (const [id, value] of typed) {
      const el = document.getElementById(id);
      if (el && wrap.contains(el)) el.value = value;
    }
    if (focused && wrap.querySelector(`#${CSS.escape(focused)}`)) document.getElementById(focused).focus({ preventScroll: true });
  };
  ctx.refresh = draw;
  draw();
}

// ---------- monthly summary (v1.0, D-031) ----------
// The last full calendar month in plain numbers. A gain shows like any other number.
function monthCard(data, today) {
  const s = monthSummary(data, today);
  if (!s.hasAny) {
    return h('section', { class: 'panel month', id: 'month-card', 'data-empty': 'true' },
      h('h2', {}, 'Monthly summary'),
      h('p', { class: 'muted' }, `A summary of each full month shows here. Nothing was logged in ${s.label}.`));
  }
  const row = (label, value, id) => h('li', {}, h('div', { class: 'sum-row' }, h('span', {}, label), h('span', { class: 'sum-val', id }, value)));
  const days = (n) => `${n} day${n === 1 ? '' : 's'}`;
  return h('section', { class: 'panel month', id: 'month-card' },
    h('h2', {}, `Monthly summary · ${s.label}`),
    h('ul', { class: 'summary' },
      row('Workouts', `${s.workouts}${s.walks ? ` · ${s.walks} walk${s.walks === 1 ? '' : 's'}` : ''}`, 'month-workouts'),
      row('Check-ins', s.checkinDays ? `${days(s.checkinDays)} of ${s.days} · ${s.avgComplete}% filled in` : 'none', 'month-checkins'),
      row('Calories', s.foodDays ? `${kcal(s.avgKcal)} a day (${days(s.foodDays)} logged)` : 'nothing logged', 'month-kcal'),
      row('Protein', s.foodDays ? `${s.avgProtein} g a day` : 'nothing logged', 'month-protein'),
      row('Weight (7-day average)', s.weight ? `${n1(s.weight.start)} → ${n1(s.weight.end)} lb (${B.signed(s.weight.change)})` : 'no weigh-ins', 'month-weight'),
      row('Waist', s.waist ? (s.waist.change === null ? `${n2(s.waist.end)} in` : `${n2(s.waist.start)} → ${n2(s.waist.end)} in (${B.signed(s.waist.change, 2)})`) : 'not measured', 'month-waist')),
    h('p', { class: 'muted small-print' }, 'Workouts count A, B and 10-minute sessions. Food averages use only the days with something logged.'));
}

// ---------- shared entry form ----------
function entryForm(ctx, { id, label, unit, inputmode, placeholder, parse, badHint, onAdd }) {
  const hint = h('small', { class: 'field-hint', role: 'alert' });
  const value = h('input', { id: `${id}-value`, type: 'text', inputmode, autocomplete: 'off', placeholder, 'aria-label': label });
  const date = h('input', { id: `${id}-date`, type: 'date', value: ctx.today, max: ctx.today, 'aria-label': `${label} date` });
  const note = h('input', { id: `${id}-note`, type: 'text', maxlength: '200', autocomplete: 'off', placeholder: 'Note (optional)', 'aria-label': `${label} note` });
  const form = h('form', { class: 'entry-form', onsubmit: (e) => {
    e.preventDefault();
    const v = parse(value.value);
    if (v === null || v === undefined) {
      value.setAttribute('aria-invalid', 'true');
      hint.textContent = badHint;
      return;
    }
    const day = date.value && date.value <= ctx.today ? date.value : ctx.today;
    // Clear this form first: the redraw after adding keeps whatever the boxes hold.
    const before = [value.value, note.value, date.value];
    value.value = ''; note.value = ''; date.value = ctx.today;
    const res = onAdd({ value: v, date: day, note: before[1] });
    if (res?.error) { [value.value, note.value, date.value] = before; hint.textContent = res.error; return; }
  } },
  h('div', { class: 'entry-row' },
    h('div', { class: 'unit-in' }, value, h('span', { class: 'unit' }, unit)),
    h('button', { type: 'submit', class: 'btn small' }, 'Add')),
  h('div', { class: 'entry-row' }, date, note),
  hint);
  value.addEventListener('input', () => { value.setAttribute('aria-invalid', 'false'); hint.textContent = ''; });
  return form;
}

function entryList(ctx, kind, entries, show, after) {
  const list = [...entries].reverse();
  const item = (e) => h('li', {},
    h('span', {}, fmtDay(e.date), e.note ? h('small', { class: 'muted block' }, e.note) : null),
    h('span', { class: 'entry-val' }, show(e)),
    h('button', { type: 'button', class: 'remove', 'aria-label': `Remove ${show(e)} on ${fmtDay(e.date)}`, onclick: () => {
      let removed;
      ctx.update((d) => { const r = B.removeEntry(d, kind, e.id); removed = r.removed; return r.data; });
      after();
      ctx.toast(`Removed ${show(e)}`, { label: 'Undo', fn: () => { ctx.update((d) => B.restoreEntry(d, kind, removed)); after(); } });
    } }, '×'));
  if (!list.length) return null;
  const recent = list.slice(0, 5);
  const rest = list.slice(5);
  return h('div', { class: 'entries' },
    h('ul', { class: 'entry-list' }, recent.map(item)),
    rest.length ? h('details', {}, h('summary', { class: 'muted' }, `All ${list.length}`), h('ul', { class: 'entry-list' }, rest.map(item))) : null);
}

// Starting point and goal for an empty panel, or a pointer to Settings when they're blank.
function goalLine(goals, kind) {
  const [unit, start, lo, hi] = kind === 'weight'
    ? ['lb', goals.weightStart, goals.weightGoalMin, goals.weightGoalMax]
    : ['in', goals.waistStart, goals.waistGoalMin, goals.waistGoalMax];
  const parts = [];
  if (B.isNum(start)) parts.push(`Starting point about ${start} ${unit}`);
  if (B.hasRange(lo, hi)) parts.push(`goal ${lo}–${hi} ${unit}`);
  if (parts.length) return `${parts.join('; ')}.`;
  return h('span', {}, 'Add your starting point and goal in ', h('a', { href: '#/settings' }, 'Settings > Body goals'), ' to see them on the chart.');
}

// ---------- weight ----------
function weightPanel(ctx, data, redraw) {
  const goals = data.settings.body;
  const sum = B.weightSummary(data, ctx.today);
  const ws = data.weighIns || [];
  const form = entryForm(ctx, {
    id: 'weight', label: 'Weight', unit: 'lb', inputmode: 'decimal', placeholder: B.isNum(goals.weightStart) ? String(goals.weightStart) : '',
    parse: B.parseWeight, badHint: 'Pounds, e.g. 192.4',
    onAdd: ({ value, date, note }) => {
      let res;
      ctx.update((d) => { res = B.addWeighIn(d, { weight: value, date, note }); return res.data || d; });
      if (res.error) return res;
      ctx.toast(`Added ${n1(value)} lb`, { label: 'Undo', fn: () => { ctx.update((d) => B.removeEntry(d, 'weighIns', res.entry.id).data); redraw(); } });
      redraw();
      return null;
    },
  });

  let head;
  if (!sum.count) {
    head = h('p', { class: 'muted' }, 'No weigh-ins yet. ', goalLine(goals, 'weight'));
  } else {
    head = h('div', { class: 'headline' },
      h('div', {}, h('span', { class: 'big', id: 'weight-avg' }, n1(sum.avg)), h('span', { class: 'unit' }, ' lb'),
        h('small', { class: 'muted block' }, sum.asOf === ctx.today ? '7-day average' : `7-day average as of ${fmtShort(sum.asOf)}`)),
      h('div', { class: 'headline-side muted' },
        sum.change === null ? null : h('span', { class: 'block', id: 'weight-change' }, `${B.signed(sum.change)} lb vs a week before`),
        h('span', { class: 'block' }, `${sum.thisWeek} weigh-in${sum.thisWeek === 1 ? '' : 's'} in the last 7 days`),
        B.hasRange(goals.weightGoalMin, goals.weightGoalMax) ? h('span', { class: 'block' }, `Goal ${goals.weightGoalMin}–${goals.weightGoalMax} lb`) : null));
  }

  let chartBox = null;
  if (ws.length) {
    const range = RANGES.find((r) => r.id === weightRange) || RANGES[1];
    const to = ctx.today;
    // 4 weeks is always 4 weeks; '3 months' and 'All' start at the first weigh-in when
    // that is more recent, so a short history isn't squeezed into one corner.
    const earliest = [ws[0].date, addDays(to, -13)].sort()[0];
    const from = range.id === '4w' ? addDays(to, -27) : range.days ? [addDays(to, -range.days + 1), earliest].sort()[1] : earliest;
    const series = B.trendSeries(ws, from, to).map((p) => ({ date: p.date, value: p.avg }));
    const wBand = B.hasRange(goals.weightGoalMin, goals.weightGoalMax);
    const chart = lineChart({
      from, to, height: 210, unit: 'lb', label: 'Weight', fit: showGoalRange ? 'all' : 'data',
      dots: ws.map((w) => ({ date: w.date, value: w.weight })),
      line: series,
      band: wBand ? { min: goals.weightGoalMin, max: goals.weightGoalMax, label: `Goal ${goals.weightGoalMin}–${goals.weightGoalMax}` } : null,
      ref: B.isNum(goals.weightStart) ? { value: goals.weightStart, label: `Start ${goals.weightStart}` } : null,
      ariaLabel: `Weight chart, ${range.label}: dots are weigh-ins, the line is the 7-day average${sum.avg !== null ? `, now ${n1(sum.avg)} lb` : ''}.${wBand ? ` Goal ${goals.weightGoalMin} to ${goals.weightGoalMax} lb${showGoalRange ? ' shaded' : ', shaded when in view, otherwise named at the chart edge'}.` : ''}`,
      describe: (date) => {
        if (!date) return 'Tap or drag across the chart to read a day.';
        const avg = B.avg7(ws, date);
        const that = ws.filter((w) => w.date === date).map((w) => n1(w.weight));
        return `${fmtDay(date)}: ${avg === null ? 'no average' : `average ${n1(avg)} lb`}${that.length ? ` · weighed ${that.join(', ')}` : ''}`;
      },
    });
    chartBox = h('div', { class: 'chart-box' },
      h('div', { class: 'chips range-chips', role: 'group', 'aria-label': 'Chart range', style: '--cols:3' },
        RANGES.map((r) => h('button', { type: 'button', class: 'chip', 'aria-pressed': String(r.id === range.id), 'data-range': r.id,
          onclick: () => { weightRange = r.id; redraw(); } }, r.label))),
      chart.readout, chart.el,
      h('p', { class: 'legend muted' }, h('span', { class: 'lg dot' }), 'weigh-in ', h('span', { class: 'lg line' }), '7-day average', wBand ? [' ', h('span', { class: 'lg band' }), 'goal'] : null),
      wBand ? h('div', { class: 'goal-toggle' },
        h('button', { type: 'button', class: 'chip', id: 'goal-toggle', 'aria-pressed': String(showGoalRange),
          onclick: () => { showGoalRange = !showGoalRange; redraw(); } }, 'Show full goal range')) : null);
  }

  return h('section', { class: 'panel weight', 'aria-label': 'Weight' },
    h('h2', {}, 'Weight'), head, form, chartBox,
    entryList(ctx, 'weighIns', ws, (e) => `${n1(e.weight)} lb`, redraw));
}

// ---------- waist ----------
function waistPanel(ctx, data, redraw) {
  const goals = data.settings.body;
  const sum = B.waistSummary(data, ctx.today);
  const xs = data.waists || [];
  const form = entryForm(ctx, {
    id: 'waist', label: 'Waist', unit: 'in', inputmode: 'decimal', placeholder: B.isNum(goals.waistStart) ? String(goals.waistStart) : '',
    parse: B.parseInches, badHint: 'Inches, e.g. 35.5 or 35 1/2',
    onAdd: ({ value, date, note }) => {
      let res;
      ctx.update((d) => { res = B.addWaist(d, { inches: value, date, note }); return res.data || d; });
      if (res.error) return res;
      ctx.toast(`Added ${n2(value)} in`, { label: 'Undo', fn: () => { ctx.update((d) => B.removeEntry(d, 'waists', res.entry.id).data); redraw(); } });
      redraw();
      return null;
    },
  });
  let head;
  if (!sum.count) {
    head = h('p', { class: 'muted' }, 'Measure around the belly button every 2 weeks. ', goalLine(goals, 'waist'));
  } else {
    head = h('div', { class: 'headline' },
      h('div', {}, h('span', { class: 'big', id: 'waist-latest' }, n2(sum.latest.inches)), h('span', { class: 'unit' }, ' in'),
        h('small', { class: 'muted block' }, `Measured ${fmtShort(sum.latest.date)}`)),
      h('div', { class: 'headline-side muted' },
        sum.change === null ? null : h('span', { class: 'block' }, `${B.signed(sum.change, 2)} in since ${fmtShort(sum.previous.date)}`),
        h('span', { class: 'block', id: 'waist-next' }, sum.nextOn <= ctx.today ? 'Due for a measurement' : `Next around ${fmtShort(sum.nextOn)}`),
        B.hasRange(goals.waistGoalMin, goals.waistGoalMax) ? h('span', { class: 'block' }, `Goal ${goals.waistGoalMin}–${goals.waistGoalMax} in`) : null));
  }
  let chartBox = null;
  if (xs.length) {
    const to = ctx.today;
    const from = [xs[0].date, addDays(to, -55)].sort()[0];
    const pts = xs.map((x) => ({ date: x.date, value: x.inches }));
    const chart = lineChart({
      from, to, height: 150, unit: 'in', digits: 2, minSpan: 2, label: 'Waist',
      dots: pts, line: pts,
      band: B.hasRange(goals.waistGoalMin, goals.waistGoalMax) ? { min: goals.waistGoalMin, max: goals.waistGoalMax, label: `Goal ${goals.waistGoalMin}–${goals.waistGoalMax}` } : null,
      ref: B.isNum(goals.waistStart) ? { value: goals.waistStart, label: `Start ${goals.waistStart}` } : null,
      ariaLabel: `Waist chart: latest ${n2(sum.latest.inches)} inches.${B.hasRange(goals.waistGoalMin, goals.waistGoalMax) ? ` Goal ${goals.waistGoalMin} to ${goals.waistGoalMax} inches shaded.` : ''}`,
      describe: (date) => {
        if (!date) return 'Tap the chart to read a measurement.';
        const near = [...xs].reverse().find((x) => x.date <= date);
        return near ? `${fmtDay(near.date)}: ${n2(near.inches)} in` : `${fmtDay(date)}: no measurement yet`;
      },
    });
    chartBox = h('div', { class: 'chart-box small' }, chart.readout, chart.el);
  }
  return h('section', { class: 'panel waist', 'aria-label': 'Waist' },
    h('h2', {}, 'Waist'), head, form, chartBox,
    entryList(ctx, 'waists', xs, (e) => `${n2(e.inches)} in`, redraw));
}

// ---------- 4-week check-in ----------
function checkCard(data, today) {
  const t = data.settings.targets;
  const c = B.monthlyCheck(data, today, t);
  const lines = [];
  let title = '4-week check-in';
  let advice = null;
  if (c.state === 'waiting') {
    lines.push(c.readyOn
      ? `Your first check-in is ready on ${fmtDay(c.readyOn)}, after 4 weeks of weigh-ins. Until then, just keep weighing in a few times a week.`
      : 'It starts after 4 weeks of weigh-ins. It compares your 7-day average and waist with 4 weeks earlier, using your plan\u2019s rule.');
  } else if (c.state === 'gap') {
    lines.push(c.missing === 'now'
      ? 'Needs a weigh-in from the last 7 days to compare. A couple this week and it\u2019s ready.'
      : `There were no weigh-ins in the week up to ${fmtShort(addDays(today, -28))}, so there\u2019s nothing to compare with yet.`);
  } else {
    lines.push(`7-day average: ${n1(c.thenAvg)} → ${n1(c.nowAvg)} lb (${B.signed(c.weightChange)} lb, ${B.signed(c.perWeek)} lb a week)`);
    lines.push(c.waistChange === null
      ? 'Waist: no measurements 4 weeks apart to compare yet.'
      : `Waist: ${n2(c.waistFrom.inches)} → ${n2(c.waistTo.inches)} in (${B.signed(c.waistChange, 2)} in)`);
    const food = recentAverage(data, today, 28);
    if (food.daysLogged) lines.push(`Food logged on ${food.daysLogged} of the last 28 days, about ${kcal(food.kcal)} kcal a day on those days.`);
    const range = (r) => `${kcal(r.kcalMin)}–${kcal(r.kcalMax)}`;
    const fromTo = c.suggest ? `: from ${range(c.suggest.from)} to about ${range(c.suggest.to)}` : '';
    if (c.state === 'flat') {
      advice = `Weight and waist haven\u2019t moved much in 4 weeks. If you\u2019ve been eating fairly consistently, the plan suggests trimming about 150–200 kcal a day${fromTo}.`;
    } else if (c.state === 'fast') {
      advice = `That\u2019s more than 1.5 lb a week. The plan suggests adding about 150–200 kcal a day back, to protect muscle and energy for work${fromTo}. The same goes if you\u2019ve been feeling drained at work.`;
    } else if (c.state === 'waist') {
      advice = 'The scale is fairly flat but your waist is down, which usually means fat loss while building muscle. No change suggested.';
    } else {
      advice = `Moving at about ${n1(Math.abs(c.perWeek))} lb a week. No change suggested.`;
    }
  }
  return h('section', { class: 'panel check-card', id: 'check-card', 'data-state': c.state },
    h('h2', {}, title),
    lines.map((l) => h('p', {}, l)),
    advice ? h('p', { class: 'advice' }, advice) : null,
    c.state === 'flat' || c.state === 'fast' ? h('a', { class: 'btn ghost small', href: '#/settings' }, 'Food targets in Settings') : null);
}

function photosLink() {
  const sub = h('span', { class: 'muted', id: 'photos-sub' }, 'Front and side, every 4 weeks. Stored only on this phone.');
  P.photoIndex().then((list) => {
    if (!list.length) return;
    const dates = [...new Set(list.map((p) => p.date))];
    sub.textContent = `${list.length} photo${list.length === 1 ? '' : 's'}, last on ${fmtShort(dates[dates.length - 1])}. Stored only on this phone.`;
  }).catch(() => {});
  return h('a', { class: 'card', href: '#/photos' },
    h('span', { class: 'card-top' }, h('strong', {}, 'Progress photos'), h('span', { 'aria-hidden': 'true' }, '›')), sub);
}

// ---------- photos page ----------
let urls = [];
const freeUrls = () => { urls.forEach((u) => URL.revokeObjectURL(u)); urls = []; };
const url = (p) => { const u = P.photoUrl(p); urls.push(u); return u; };
let comparePose = 'front';
let compareA = null, compareB = null;

// Free the photo memory when leaving the photos page.
window.addEventListener('hashchange', () => { if (!location.hash.startsWith('#/photos')) freeUrls(); });

export function renderPhotos(app, ctx) {
  const wrap = h('div');
  const status = h('p', { class: 'muted', id: 'photo-status', 'aria-live': 'polite' });
  app.append(
    h('p', { class: 'back' }, h('a', { href: '#/body' }, '‹ Body')),
    h('header', { class: 'page-head' }, h('h1', {}, 'Progress photos'),
      h('p', { class: 'muted' }, 'Front and side, same spot and lighting, every 4 weeks. Photos show changes the scale hides.')),
    addPanel(ctx, status, () => draw()),
    wrap);

  async function draw() {
    freeUrls();
    let list;
    try { list = await P.allPhotos(); } catch {
      if (!location.hash.startsWith('#/photos')) return;
      fill(wrap, h('p', { class: 'panel muted' }, 'Photo storage isn\u2019t available here (private browsing?). Weight and waist still work.'));
      return;
    }
    if (!location.hash.startsWith('#/photos')) return; // left the page while loading
    fill(wrap, comparePanel(list, draw), allPanel(ctx, list, draw), backupPanel(ctx, list, status, draw));
  }
  ctx.refresh = draw;
  draw();
}

function addPanel(ctx, status, after) {
  const date = h('input', { id: 'photo-date', type: 'date', value: ctx.today, max: ctx.today, 'aria-label': 'Photo date' });
  const picker = (pose) => {
    const input = h('input', { type: 'file', accept: 'image/*', hidden: true, 'data-pose': pose.id, onchange: async (e) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      const day = date.value && date.value <= ctx.today ? date.value : ctx.today;
      const id = P.photoId(day, pose.id);
      try {
        const existing = (await P.photoIndex()).some((p) => p.id === id);
        if (existing && !confirm(`Replace the ${pose.label.toLowerCase()} photo for ${fmtDay(day)}?`)) return;
        status.textContent = 'Saving…';
        const img = await P.resizeImage(file);
        await P.savePhoto({ date: day, pose: pose.id, type: img.type, width: img.width, height: img.height, at: new Date().toISOString() }, img.bytes);
        status.textContent = `Saved the ${pose.label.toLowerCase()} photo for ${fmtShort(day)} (${Math.round(img.bytes.byteLength / 1024)} KB).`;
        compareB = day;
        after();
      } catch (err) {
        status.textContent = err?.name === 'QuotaExceededError' ? 'The phone is out of space for photos.' : (err?.message || 'Couldn\u2019t save that photo.');
      }
    } });
    return [input, h('button', { type: 'button', class: 'btn ghost small', onclick: () => input.click() }, `Add ${pose.label.toLowerCase()}`)];
  };
  return h('section', { class: 'panel' },
    h('h2', {}, 'Add photos'),
    h('div', { class: 'entry-row' }, h('label', { for: 'photo-date', class: 'muted' }, 'Date'), date),
    h('div', { class: 'photo-add' }, P.POSES.flatMap(picker)),
    status);
}

function comparePanel(list, redraw) {
  const posePhotos = list.filter((p) => p.pose === comparePose);
  const dates = posePhotos.map((p) => p.date);
  if (!dates.includes(compareA)) compareA = dates[0] || null;
  if (!dates.includes(compareB) || compareB === compareA) compareB = dates[dates.length - 1] || null;
  const select = (value, set, id, label) => h('select', { id, 'aria-label': label, onchange: (e) => { set(e.target.value); redraw(); } },
    dates.map((d) => h('option', { value: d, selected: d === value }, fmtShort(d))));
  const fig = (date) => {
    const p = posePhotos.find((x) => x.date === date);
    return h('figure', { class: 'cmp-fig' }, p ? h('img', { src: url(p), alt: `${comparePose} photo, ${fmtDay(date)}` }) : null, h('figcaption', { class: 'muted' }, date ? fmtShort(date) : ''));
  };
  return h('section', { class: 'panel compare' },
    h('h2', {}, 'Compare'),
    h('div', { class: 'chips', role: 'group', 'aria-label': 'Pose', style: '--cols:2' },
      P.POSES.map((pose) => h('button', { type: 'button', class: 'chip', 'aria-pressed': String(pose.id === comparePose), 'data-pose': pose.id,
        onclick: () => { comparePose = pose.id; redraw(); } }, pose.label))),
    dates.length >= 2
      ? [h('div', { class: 'cmp-pick' },
        select(compareA, (v) => { compareA = v; }, 'cmp-a', 'Earlier photo date'),
        h('span', { class: 'muted' }, 'vs'),
        select(compareB, (v) => { compareB = v; }, 'cmp-b', 'Later photo date')),
      h('div', { class: 'cmp-grid' }, fig(compareA), fig(compareB))]
      : h('p', { class: 'muted' }, `Add ${comparePose} photos on two different dates to compare them side by side.`));
}

function allPanel(ctx, list, redraw) {
  if (!list.length) return h('p', { class: 'panel muted' }, 'No photos yet. Your plan suggests starting photos before your first workout.');
  const dates = [...new Set(list.map((p) => p.date))].reverse();
  return h('section', { class: 'panel' },
    h('h2', {}, 'All photos'),
    h('ul', { class: 'photo-days' }, dates.map((d) => h('li', {},
      h('span', { class: 'photo-day' }, fmtDay(d)),
      h('div', { class: 'thumbs' }, list.filter((p) => p.date === d).map((p) => h('div', { class: 'thumb' },
        h('img', { src: url(p), alt: `${p.pose} photo, ${fmtDay(d)}`, loading: 'lazy' }),
        h('button', { type: 'button', class: 'remove', 'aria-label': `Delete ${p.pose} photo for ${fmtDay(d)}`, onclick: async () => {
          if (!confirm(`Delete the ${p.pose} photo for ${fmtDay(d)}? This can't be undone unless it's in a photo backup.`)) return;
          await P.deletePhoto(p.id);
          ctx.toast('Photo deleted.');
          redraw();
        } }, '×'),
        h('small', { class: 'muted' }, p.pose === 'front' ? 'Front' : 'Side'))))))));
}

function backupPanel(ctx, list, status, redraw) {
  const bytes = list.reduce((s, p) => s + (p.size || p.bytes?.byteLength || 0), 0);
  const input = h('input', { type: 'file', accept: '.json,application/json', hidden: true, id: 'photo-restore', onchange: async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const { exportedAt, photos } = P.parsePhotoBackup(await file.text());
      const plan = P.planPhotoRestore(list.map((p) => p.id), photos);
      if (!plan.add.length) { status.textContent = 'Every photo in that backup is already on this phone.'; return; }
      const when = exportedAt ? new Date(exportedAt).toLocaleDateString() : 'an unknown date';
      if (!confirm(`Add ${plan.add.length} photo${plan.add.length === 1 ? '' : 's'} from the backup of ${when}?${plan.skipped ? ` (${plan.skipped} already here are kept as they are.)` : ''}`)) return;
      try {
        for (const p of plan.add) await P.savePhoto(p, p.bytes);
      } finally { redraw(); }
      ctx.toast(`Restored ${plan.add.length} photo${plan.add.length === 1 ? '' : 's'}.`);
    } catch (err) {
      status.textContent = err?.message || 'Couldn\u2019t read that file.';
    }
  } });
  return h('section', { class: 'panel' },
    h('h2', {}, 'Photo backup'),
    h('p', { class: 'muted' }, 'Photos are kept apart from the main backup so that one stays small. iPhone can clear a web app\u2019s storage (for example if the app is deleted from the home screen), so save a photo backup to Files now and then, say after each set of photos.'),
    h('p', { id: 'photo-usage' }, list.length ? `${list.length} photo${list.length === 1 ? '' : 's'}, about ${(bytes / 1048576).toFixed(1)} MB.` : 'Nothing to back up yet.'),
    list.length ? h('button', { class: 'btn', onclick: () => exportPhotos(ctx, list) }, 'Save photo backup') : null,
    h('button', { class: 'btn ghost', onclick: () => input.click() }, 'Restore photos'),
    input,
    h('p', { class: 'muted small-print' }, 'Restoring adds photos that are missing and never deletes any.'));
}

async function exportPhotos(ctx, list) {
  const now = new Date();
  const name = P.photoBackupFileName(now);
  const file = new File([JSON.stringify(P.makePhotoBackup(list, now))], name, { type: 'application/json' });
  try {
    if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], title: name });
    else {
      const u = URL.createObjectURL(file);
      h('a', { href: u, download: name }).click();
      setTimeout(() => URL.revokeObjectURL(u), 10000);
    }
    ctx.toast('Photo backup ready.');
  } catch (err) {
    if (err?.name !== 'AbortError') ctx.toast('Couldn\u2019t make the photo backup.');
  }
}

// ---------- Settings > Body goals ----------
const show = (v) => (B.isNum(v) ? String(v) : '');
export function bodyGoalsSection(getData, setBody) {
  const row = (label, unit, keys) => {
    const input = (key, aria) => h('input', {
      type: 'text', inputmode: 'decimal', class: 'num-in', id: `b-${key}`, 'aria-label': aria, value: show(getData().settings.body[key]),
      onchange: (e) => {
        const n = Number(String(e.target.value).replace(',', '.').trim());
        if (Number.isFinite(n) && String(e.target.value).trim() !== '') setBody(B.cleanBody({ ...getData().settings.body, [key]: n }, getData().settings.body));
        for (const k of keys) document.getElementById(`b-${k}`).value = show(getData().settings.body[k]);
      },
    });
    return h('div', { class: 'row' }, h('span', {}, label),
      h('div', { class: 'range-in' }, keys.length === 2
        ? [input(keys[0], `${label} from`), h('span', { class: 'muted' }, 'to'), input(keys[1], `${label} to`)]
        : input(keys[0], label), h('span', { class: 'muted' }, unit)));
  };
  return h('section', { class: 'panel' },
    h('h2', {}, 'Body goals'),
    row('Weight goal', 'lb', ['weightGoalMin', 'weightGoalMax']),
    row('Starting weight', 'lb', ['weightStart']),
    row('Waist goal', 'in', ['waistGoalMin', 'waistGoalMax']),
    row('Starting waist', 'in', ['waistStart']),
    h('p', { class: 'muted small-print' }, 'Shaded on the charts; the start is a dashed line. Leave any of them blank if you prefer.'));
}

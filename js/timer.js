// Pure timer logic for stretch routines. No DOM, no clocks: every function
// takes `now` (ms) so it can be tested and so it stays correct after iOS
// pauses the page in the background (we compare timestamps, never count ticks).

export const DEFAULT_GET_READY = 5;
export const DEFAULT_TRANSITION = 5;

// Turn a routine into a flat list of timed steps.
// A move with `sides` becomes two steps (left, then right). `sides` is true
// (labels "Left side") or a word such as 'leg' or 'hand' ("Left leg").
export function expandRoutine(routine, opts = {}) {
  const getReady = opts.getReady ?? DEFAULT_GET_READY;
  const transition = opts.transition ?? routine.transition ?? DEFAULT_TRANSITION;
  const steps = [];
  routine.moves.forEach((move, moveIndex) => {
    const word = typeof move.sides === 'string' ? move.sides : 'side';
    const sides = move.sides ? [`Left ${word}`, `Right ${word}`] : [null];
    sides.forEach((side, sideIndex) => {
      const isFirst = moveIndex === 0 && sideIndex === 0;
      const prepSeconds = isFirst ? getReady : transition;
      if (prepSeconds > 0) {
        steps.push({
          kind: 'prep',
          name: isFirst ? 'Get ready' : sideIndex === 1 ? `Switch ${word}s` : 'Next up',
          upNext: move.name + (side ? ` (${side.toLowerCase()})` : ''),
          seconds: prepSeconds,
        });
      }
      steps.push({
        kind: 'move',
        name: move.name,
        side,
        cue: move.cue || '',
        note: move.note || '',
        seconds: move.seconds,
      });
    });
  });
  return steps;
}

export function totalSeconds(steps) {
  return steps.reduce((sum, s) => sum + s.seconds, 0);
}

export function createTimer(steps) {
  if (!steps.length) throw new Error('A routine needs at least one step');
  // spentMs[i] = time actually spent on step i (skipped steps don't count).
  return { steps, index: 0, status: 'idle', endsAt: null, remainingMs: steps[0].seconds * 1000, spentMs: {} };
}

export function remainingMs(t, now) {
  if (t.status === 'running') return Math.max(0, t.endsAt - now);
  if (t.status === 'done') return 0;
  return t.remainingMs;
}

export function start(t, now) {
  if (t.status === 'running' || t.status === 'done') return t;
  return { ...t, status: 'running', endsAt: now + t.remainingMs };
}

export const resume = start;

export function pause(t, now) {
  if (t.status !== 'running') return t;
  return { ...t, status: 'paused', remainingMs: Math.max(0, t.endsAt - now), endsAt: null };
}

// Catch up with the clock. Moves through as many steps as have fully elapsed
// (e.g. after the phone was locked) and reports how many steps changed.
export function advance(t, now) {
  if (t.status !== 'running') return { timer: t, stepsPassed: 0 };
  let { index, endsAt } = t;
  let stepsPassed = 0;
  const spentMs = { ...t.spentMs };
  while (now >= endsAt) {
    spentMs[index] = t.steps[index].seconds * 1000;
    index += 1;
    stepsPassed += 1;
    if (index >= t.steps.length) {
      return { timer: { ...t, index: t.steps.length - 1, status: 'done', endsAt: null, remainingMs: 0, spentMs }, stepsPassed };
    }
    endsAt += t.steps[index].seconds * 1000;
  }
  if (!stepsPassed) return { timer: t, stepsPassed: 0 };
  return { timer: { ...t, index, endsAt, spentMs }, stepsPassed };
}

// Jump to a step with its full time. Keeps running/paused state.
export function goTo(t, index, now) {
  t = creditCurrent(t, now);
  if (index >= t.steps.length) {
    return { ...t, index: t.steps.length - 1, status: 'done', endsAt: null, remainingMs: 0 };
  }
  const i = Math.max(0, index);
  const full = t.steps[i].seconds * 1000;
  const status = t.status === 'done' ? 'paused' : t.status;
  if (status === 'running') return { ...t, index: i, status, endsAt: now + full };
  return { ...t, index: i, status, endsAt: null, remainingMs: full };
}

export function skip(t, now) {
  return goTo(t, t.index + 1, now);
}

// Back: restart the current step if more than 3 s in, otherwise go to the previous one.
export function back(t, now) {
  const elapsed = t.steps[t.index].seconds * 1000 - remainingMs(t, now);
  return goTo(t, elapsed > 3000 ? t.index : t.index - 1, now);
}

function elapsedMs(t, now) {
  if (t.status === 'done') return 0;
  return t.steps[t.index].seconds * 1000 - remainingMs(t, now);
}

// Remember time spent on the current step before leaving it.
function creditCurrent(t, now) {
  const spent = Math.max(t.spentMs[t.index] || 0, elapsedMs(t, now));
  return { ...t, spentMs: { ...t.spentMs, [t.index]: spent } };
}

// Seconds actually spent on stretches. Prep steps and skipped time don't count.
export function movedSeconds(t, now) {
  const c = creditCurrent(t, now);
  let ms = 0;
  t.steps.forEach((s, i) => {
    if (s.kind === 'move') ms += Math.min(s.seconds * 1000, c.spentMs[i] || 0);
  });
  return Math.round(ms / 1000);
}

(function (root) {
  'use strict';

  // 40 yd step chart, first seven landings. Each value is the front-foot position from the start line in total
  // inches (2'11" is 35). Each row is one 0.1 s band of 40 yd time. The chart's original publisher is not recorded.
  // Coach-only reference: not a goal, score or ranking.
  const bands = Object.freeze([
    Object.freeze({low: 4800, label: '4.8–5.0 s', inches: Object.freeze([35, 75, 120, 170, 224, 282, 344])}),
    Object.freeze({low: 4700, label: '4.7–4.9 s', inches: Object.freeze([36, 78, 125, 177, 234, 295, 360])}),
    Object.freeze({low: 4600, label: '4.6–4.8 s', inches: Object.freeze([37, 80, 128, 181, 239, 301, 367])}),
    Object.freeze({low: 4500, label: '4.5–4.7 s', inches: Object.freeze([38, 82, 132, 183, 243, 307, 375])}),
    Object.freeze({low: 4400, label: '4.4–4.6 s', inches: Object.freeze([39, 83, 134, 185, 246, 311, 383])}),
    Object.freeze({low: 4300, label: '4.3–4.5 s', inches: Object.freeze([40, 85, 137, 188, 250, 316, 389])})
  ]);

  // Time is read to the nearest millisecond and placed in its 0.1 s band: 4.62 s is in the 4.6–4.8 s row.
  // Times from 4.8 to 5.0 s share the slowest row. Times outside 4.300–5.000 s have no row.
  function bandFor(time) {
    const ms = Number.isFinite(time) ? Math.round(time * 1000) : NaN;
    if (!(ms >= 4300 && ms <= 5000)) return null;
    const low = Math.min(Math.max(Math.floor(ms / 100) * 100, 4300), 4800);
    return bands.find(b => b.low === low) ?? null;
  }

  // Compares the first seven landings with the row for the run's 40 yd time. Only positions marked by hand count.
  // Positions estimated between timing lines are never compared. Marks are yards from the start line.
  function compare(steps, time, distance) {
    const row = distance === 40 ? bandFor(time) : null;
    if (!row) return null;
    const list = Array.isArray(steps) ? steps : [];
    const marks = row.inches.map((reference, i) => {
      const step = list.find(s => s.index === i + 1 && s.valid === true &&
        typeof s.yd === 'number' && s.positionEstimated !== true);
      const mine = step ? Math.round(step.yd * 36) : null;
      return {step: i + 1, mine, reference, difference: mine == null ? null : mine - reference};
    });
    return {label: row.label, marks, marked: marks.filter(m => m.mine != null).length, of: marks.length};
  }

  root.SprintStepChart = Object.freeze({bandFor, compare, bands});
})(globalThis);

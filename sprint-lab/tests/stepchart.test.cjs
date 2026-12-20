'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
require('../src/engine.js');
require('../src/stepchart.js');
const { analyze } = globalThis.SprintEngine;
const { bandFor, compare, bands } = globalThis.SprintStepChart;

// Transcribed from the 40 yd step chart, slowest row first. Values are total inches from the front foot.
const chart = [
  [35, 75, 120, 170, 224, 282, 344],
  [36, 78, 125, 177, 234, 295, 360],
  [37, 80, 128, 181, 239, 301, 367],
  [38, 82, 132, 183, 243, 307, 375],
  [39, 83, 134, 185, 246, 311, 383],
  [40, 85, 137, 188, 250, 316, 389]
];

// A 40 yd run at 100 fps. The finish frame 462 gives 4.62 s.
function run(steps, overrides = {}) {
  return {
    id: 'run', athleteId: 'a', date: '2026-12-19', distance: 40, fps: 100, start: 0, frames: 600,
    splits: {10: 200, 20: 320, 30: 430, 40: 462}, steps, ...overrides
  };
}

test('chart rows match the transcribed 40 yd step table', () => {
  assert.deepEqual(bands.map(b => [...b.inches]), chart);
  assert.deepEqual(bands.map(b => b.label),
    ['4.8–5.0 s', '4.7–4.9 s', '4.6–4.8 s', '4.5–4.7 s', '4.4–4.6 s', '4.3–4.5 s']);
});

test('positions grow along each row, and faster rows cover more ground at every step', () => {
  bands.forEach((band, i) => {
    band.inches.forEach((v, j) => {
      if (j > 0) assert.ok(v > band.inches[j - 1], 'row ' + i + ' step ' + (j + 1));
    });
    if (i > 0) band.inches.forEach((v, j) => assert.ok(v > bands[i - 1].inches[j], 'row ' + i + ' step ' + (j + 1)));
  });
});

test('time bands: 0.1 s rows, boundaries included, no row outside 4.300–5.000 s', () => {
  const label = t => bandFor(t)?.label ?? null;
  assert.equal(label(4.3), '4.3–4.5 s');
  assert.equal(label(4.4), '4.4–4.6 s');
  assert.equal(label(4.499), '4.4–4.6 s');
  assert.equal(label(4.5), '4.5–4.7 s');
  assert.equal(label(4.62), '4.6–4.8 s');
  assert.equal(label(4.799), '4.7–4.9 s');
  assert.equal(label(4.8), '4.8–5.0 s');
  assert.equal(label(4.95), '4.8–5.0 s');
  assert.equal(label(5), '4.8–5.0 s');
  assert.equal(label(576 / 120), '4.8–5.0 s'); // a frame count can leave a float just under 4.8
  assert.equal(label(4.2994), null);
  assert.equal(label(5.001), null);
  assert.equal(label(NaN), null);
  assert.equal(label(null), null);
});

test('measured landings are compared with the row for the run time; unmarked steps stay blank', () => {
  const steps = [
    {foot: 'L', contact: 20, off: 28, yd: 1.0},
    {foot: 'R', contact: 40, off: 48, yd: 2.2},
    {foot: 'L', contact: 60, off: 68, yd: 3.5},
    {foot: 'R', contact: 80, off: 88, yd: 5.0},
    {foot: 'L', contact: 100, off: 108},
    {foot: 'R', contact: 120, off: 128, yd: 8.4},
    {foot: 'L', contact: 140, off: 148, yd: 10.2}
  ];
  const a = analyze(run(steps));
  assert.equal(a.time, 4.62);
  const r = compare(a.steps, a.time, a.distance);
  assert.equal(r.label, '4.6–4.8 s');
  assert.equal(r.of, 7);
  assert.equal(r.marked, 6);
  assert.deepEqual(r.marks.map(m => m.reference), chart[2]);
  assert.deepEqual(r.marks.map(m => m.mine), [36, 79, 126, 180, null, 302, 367]);
  assert.deepEqual(r.marks.map(m => m.difference), [-1, -1, -2, -1, null, 1, 0]);
});

test('only the first seven landings are compared', () => {
  const steps = [1, 2, 3, 4, 5, 6, 7, 8].map(n => ({
    foot: n % 2 ? 'L' : 'R', contact: 10 * n + 10, off: 10 * n + 18, yd: n
  }));
  const a = analyze(run(steps));
  const r = compare(a.steps, a.time, a.distance);
  assert.equal(r.marks.length, 7);
  assert.equal(r.marked, 7);
});

test('positions estimated between timing lines are never compared', () => {
  const steps = [
    {foot: 'L', contact: 20, off: 28},
    {foot: 'R', contact: 40, off: 48},
    {foot: 'L', contact: 60, off: 68}
  ];
  const a = analyze(run(steps));
  const r = compare(a.steps, a.time, a.distance);
  assert.equal(r.marked, 0);
  assert.ok(r.marks.every(m => m.mine === null && m.difference === null));
});

test('no comparison for other distances, a missing finish or a missing time', () => {
  const steps = [{foot: 'L', contact: 20, off: 28, yd: 1}];
  const short = analyze(run(steps, {distance: 20, splits: {10: 200, 20: 320}}));
  assert.equal(short.time, 3.2);
  assert.equal(compare(short.steps, short.time, short.distance), null);
  const unfinished = analyze(run(steps, {splits: {10: 200, 20: 320, 30: 430}}));
  assert.equal(unfinished.time, null);
  assert.equal(compare(unfinished.steps, unfinished.time, unfinished.distance), null);
});

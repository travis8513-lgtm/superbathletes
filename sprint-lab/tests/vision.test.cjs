'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
require('../src/vision.js');

const width = 240, height = 136;
const fps = 120, start = 30, end = 690;
const marks = [0.08, 0.31, 0.50, 0.68, 0.86];
function position(yd) {
  const i = Math.min(marks.length - 2, Math.floor(yd / 10));
  return marks[i] + (marks[i + 1] - marks[i]) * (yd / 10 - i);
}

// Rasterize an upright figure, moving arms and feet, and fixed gates on a textured field.
function raster(frame, options) {
  const data = new Uint8ClampedArray(width * height * 4);
  const seconds = (frame - start) / fps;
  // Accelerate from rest to 10 yd/s over two seconds, then hold that pace.
  const yd = options.accelerate ? (seconds < 2 ? 2.5 * seconds ** 2 : 10 * seconds - 10) : seconds * 8;
  function paint(x, y, v) {
    const i = (y * width + x) * 4;
    data[i] = v;
    data[i + 1] = v + 12;
    data[i + 2] = v;
    data[i + 3] = 255;
  }
  function rect(cx, y, w, h, v) {
    const left = Math.round(cx - w / 2);
    for (let row = y; row < y + h; row++) {
      for (let x = left; x < left + w; x++) {
        if (x >= 0 && x < width) paint(x, row, v);
      }
    }
  }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const shift = options.pan ? frame : 0;
      paint(x, y, 55 + ((x + shift) * 31 + y * 11) % 90 + (frame % 9));
    }
  }
  for (const mark of marks) rect(width * mark, 96, 3, 8, 210);
  function draw(x, y) {
    const center = width * (options.reverse ? 1 - x : x);
    const stride = Math.round(Math.sin(frame / 10) * 3);
    rect(center, y, 4, 4, 236);
    rect(center, y + 4, 6, 11, 231);
    rect(center - stride, y + 15, 2, 8, 0);
    rect(center + stride, y + 15, 2, 8, 0);
    rect(center + stride, y + 6, 3, 5, 231);
  }
  if (!options.still && !(options.gap && Math.abs(yd - 20) < 1.25)) draw(position(yd), 70);
  if (options.crowd) draw(position(yd * 0.88), 33);
  return data;
}

async function simulate(scene = {}, overrides = {}) {
  let frame;
  const seeks = [], progress = [];
  const timeline = { starts: { length: end + 1 } };
  const video = { videoWidth: width, videoHeight: height, pause() { this.paused = true; } };
  globalThis.SprintMedia = {
    async seek(target, index, rate, map) {
      assert.equal(target, video);
      assert.equal(rate, 30);
      assert.equal(map, timeline);
      assert.ok(video.paused);
      seeks.push(index);
      frame = index;
      return !scene.interrupt;
    }
  };
  globalThis.document = {
    createElement(tag) {
      assert.equal(tag, 'canvas');
      return { getContext: () => ({
        drawImage(target) { assert.equal(target, video); },
        getImageData() { return { data: raster(frame, scene) }; }
      }) };
    }
  };
  const gates = scene.reverse ? marks.map(x => 1 - x) : marks;
  const result = await globalThis.SprintVision.scan(video, {
    start, end, fps, playbackFps: 30, timeline, gates,
    onProgress: value => progress.push(value), ...overrides
  });
  return { result, seeks, progress };
}

for (const reverse of [false, true]) {
  test('tracks a synthetic 40-yard run ' + (reverse ? 'right to left' : 'left to right'), async () => {
    const { result, seeks, progress } = await simulate({ reverse });
    const { splits, confidence, track } = result;
    for (const gate of [10, 20, 30, 40]) {
      const expected = start + gate / 8 * fps;
      assert.ok(Math.abs(splits[gate] - expected) <= 3, JSON.stringify(splits));
    }
    assert.ok(confidence > 0 && confidence <= 1);
    assert.ok(track.length > 70);
    assert.ok(track.every((p, i) => p.x >= 0 && p.x <= 1 && Number.isFinite(p.yd) &&
      (!i || p.frame > track[i - 1].frame)));
    assert.equal(new Set(seeks).size, seeks.length);
    assert.ok(seeks.length <= 97);
    assert.equal(progress[0], 0);
    assert.equal(progress.at(-1), 1);
    assert.ok(progress.every((v, i) => !i || v > progress[i - 1]));
  });
}

test('follows an accelerating target, including an isolated 10-yard review', async () => {
  const { result } = await simulate({ accelerate: true });
  for (let gate = 10; gate <= 40; gate += 10) {
    const expected = start + (gate / 10 + 1) * fps;
    assert.ok(Math.abs(result.splits[gate] - expected) <= 3, JSON.stringify(result.splits));
  }
  const short = await simulate({ accelerate: true }, {
    end: start + 2.25 * fps,
    gates: marks.slice(0, 2)
  });
  assert.deepEqual(Object.keys(short.result.splits), ['10']);
  assert.ok(Math.abs(short.result.splits[10] - (start + 2 * fps)) <= 3);
});

for (const scene of [{ still: true }, { crowd: true }, { pan: true }]) {
  test('withholds suggestions for ' + Object.keys(scene)[0], async () => {
    const { result } = await simulate(scene);
    assert.deepEqual(result.splits, {});
    assert.equal(result.confidence, 0);
    assert.ok(result.warnings.length);
  });
}

test('does not infer a crossing hidden by an occlusion', async () => {
  const { result } = await simulate({ gap: true });
  assert.deepEqual(Object.keys(result.splits), ['10']);
  assert.ok(result.warnings.some(w => w.includes('early gates')));
});

test('never extrapolates beyond the last visible crossing', async () => {
  const { result } = await simulate({}, { end: start + 330 });
  assert.deepEqual(Object.keys(result.splits), ['10', '20']);
});

test('reversing gates without reversing the run produces no suggestions', async () => {
  const { result } = await simulate({}, { gates: [...marks].reverse() });
  assert.deepEqual(result.splits, {});
});

test('rejects invalid input and propagates interrupted seeks and cancellation', async () => {
  for (const gates of [[], [0.2, 0.1, 0.8], [0, NaN], [0, 1.2], [0, 0.001]]) {
    await assert.rejects(simulate({}, { gates }), /gate/i);
  }
  await assert.rejects(simulate({}, { fps: 0 }), /frame/i);
  await assert.rejects(simulate({}, { end: end + 1 }), /range/i);
  await assert.rejects(simulate({ interrupt: true }), { name: 'AbortError' });
  const controller = new AbortController();
  await assert.rejects(simulate({}, {
    signal: controller.signal,
    onProgress: p => { if (p > 0.2) controller.abort(); }
  }), { name: 'AbortError' });
});

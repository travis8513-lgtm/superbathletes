// Optional, local fixed-camera motion analysis. No network access or persistent state.
(function (root) {
  'use strict';

  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const empty = message => ({ splits: {}, confidence: 0, warnings: [message], track: [] });

  function calibration(gates, width) {
    if (!Array.isArray(gates) || gates.length < 2 ||
        !Array.from(gates).every(x => Number.isFinite(x) && x >= 0 && x <= 1)) {
      throw new Error('Set the start and each 10-yard gate inside the video.');
    }
    const direction = Math.sign(gates[1] - gates[0]);
    const marks = gates.map(x => direction * x);
    for (let i = 1; i < marks.length; i++) {
      if ((marks[i] - marks[i - 1]) * width < 8) {
        throw new Error('Place gates in running order with enough space between them.');
      }
    }
    // Piecewise interpolation supports unequal spacing and either running direction.
    return x => {
      const u = x * direction;
      let i = 1;
      while (i < marks.length - 1 && u > marks[i]) i++;
      return 10 * (i - 1 + (u - marks[i - 1]) / (marks[i] - marks[i - 1]));
    };
  }

  // Median per channel removes a moving subject from most of the background.
  function background(references) {
    const bg = new Uint8Array(references[0].length);
    const v = new Uint8Array(references.length);
    for (let i = 0; i < bg.length; i++) {
      if (i % 4 === 3) continue;
      for (let j = 0; j < v.length; j++) {
        const x = references[j][i];
        let k = j;
        while (k > 0 && v[k - 1] > x) {
          v[k] = v[k - 1];
          k--;
        }
        v[k] = x;
      }
      bg[i] = v[v.length >> 1];
    }
    return bg;
  }

  function detector(w, h, bg, yards, finish) {
    const n = w * h;
    const mask = new Uint8Array(n);
    const queue = new Int32Array(n);
    const histogram = new Uint32Array(511);
    return pixels => {
      // Estimate uniform exposure changes from a sparse sample of the whole frame.
      histogram.fill(0);
      let count = 0;
      for (let i = 1; i < pixels.length; i += 4 * 17) {
        histogram[255 + pixels[i] - bg[i]]++;
        count++;
      }
      let mid = 0;
      for (let sum = 0; sum + histogram[mid] < count / 2; mid++) sum += histogram[mid];
      const offset = mid - 255;
      let changed = 0;
      for (let p = 0; p < n; p++) {
        const i = p * 4;
        const diff = Math.abs(pixels[i] - bg[i] - offset) +
          Math.abs(pixels[i + 1] - bg[i + 1] - offset) +
          Math.abs(pixels[i + 2] - bg[i + 2] - offset);
        mask[p] = diff >= 84 ? 1 : 0;
        changed += mask[p];
      }
      // Discard cuts, pan, broad camera shake and abrupt illumination changes.
      if (changed > 0.15 * n || Math.abs(offset) > 38) return null;
      const candidates = [];
      for (let p = 0; p < n; p++) {
        if (!mask[p]) continue;
        mask[p] = 0;
        queue[0] = p;
        let left = w, right = 0, top = h, bottom = 0, size = 1;
        // Join nearby foreground pixels across small compression or clothing gaps.
        for (let k = 0; k < size; k++) {
          const q = queue[k], x = q % w, y = (q / w) | 0;
          left = Math.min(left, x);
          right = Math.max(right, x);
          top = Math.min(top, y);
          bottom = Math.max(bottom, y);
          for (let r = Math.max(0, y - 2); r <= Math.min(h - 1, y + 2); r++) {
            const stop = r * w + Math.min(w - 1, x + 2);
            for (let j = r * w + Math.max(0, x - 2); j <= stop; j++) {
              if (mask[j]) {
                mask[j] = 0;
                queue[size++] = j;
              }
            }
          }
        }
        const height = bottom - top + 1;
        const width = right - left + 1;
        if (height < Math.max(6, h * 0.032) || height > h * 0.94 ||
            width < 2 || width > height * 1.6 || size < Math.max(10, n * 0.00009) ||
            size < width * height * 0.08) continue;
        // Prefer the middle of the upper body over the extending arms and legs.
        let sum = 0, votes = 0;
        for (let k = 0; k < size; k++) {
          const row = ((queue[k] / w) | 0) - top;
          if (row >= 0.18 * height && row <= 0.62 * height) {
            sum += queue[k] % w + 0.5;
            votes++;
          }
        }
        if (votes < 3) continue;
        const x = sum / votes / w;
        const yd = yards(x);
        if (yd >= -4 && yd <= finish + 5) {
          candidates.push({ x, yd, size, height, y: (top + bottom) / 2 });
        }
      }
      return candidates.sort((a, b) => b.size - a.size).slice(0, 8);
    };
  }

  // Keep a coherent path connected to the manual start, allowing brief occlusions.
  function follow(samples, fps) {
    let best = null;
    for (let i = 0; i < samples.length; i++) {
      const { frame, candidates } = samples[i];
      for (const candidate of candidates) {
        const node = Object.assign(candidate, { frame, i, prev: null, score: -Infinity });
        if ((frame - samples[0].frame) / fps <= 1.5 && Math.abs(node.yd) <= 3) {
          node.score = 1 - Math.abs(node.yd) / 4;
        }
        for (let j = i - 1; j >= 0 && j >= i - 5; j--) {
          const dt = (frame - samples[j].frame) / fps;
          if (dt > 0.45) break;
          for (const prev of samples[j].candidates) {
            if (!Number.isFinite(prev.score)) continue;
            const dy = Math.abs(prev.y - node.y) / Math.max(prev.height, node.height);
            const distance = node.yd - prev.yd;
            const scale = Math.abs(Math.log(prev.height / node.height));
            if (distance < -0.45 || distance > 17 * dt + 0.5 ||
                dy > 0.6 || scale > 0.7) continue;
            const score = prev.score + 1 + distance * 0.4 -
              (i - j - 1) * 0.3 - dy - scale * 0.5;
            if (score > node.score) {
              node.score = score;
              node.prev = prev;
            }
          }
        }
        if (Number.isFinite(node.score) && (!best || node.score > best.score)) best = node;
      }
    }
    const path = [];
    while (best) {
      path.push(best);
      best = best.prev;
    }
    return path.reverse();
  }

  function crossings(samples, fps, finish) {
    const path = follow(samples, fps);
    const first = path[0], last = path[path.length - 1];
    if (path.length < 6 || last.yd - first.yd < 5) {
      return empty('No clear run from the start gate. Check gate order and trim to one sprint.');
    }
    const coverage = path.length / (last.i - first.i + 1);
    if (coverage < 0.65) return empty('Motion was too intermittent. Mark splits manually.');
    let crowded = 0;
    for (const point of path) {
      if (samples[point.i].candidates.some(other =>
        other !== point && other.size >= point.size * 0.45 &&
        other.height >= point.height * 0.6)) crowded++;
    }
    if (crowded > path.length * 0.22) {
      return empty('Multiple moving shapes could be the runner. Use one athlete or mark splits manually.');
    }

    const splits = {}, warnings = [];
    let previous = first.frame;
    for (let gate = 10; gate <= finish; gate += 10) {
      const i = path.findIndex(point => point.yd >= gate);
      if (i < 1) break;
      const a = path[i - 1], b = path[i];
      const dt = (b.frame - a.frame) / fps;
      const speed = (b.yd - a.yd) / dt;
      // Require direct evidence around the gate. Never extrapolate a finish.
      if (dt > 0.25 || b.i - a.i > 2 || speed < 0.5 || speed > 18) break;
      const frame = Math.round(a.frame + (gate - a.yd) / (b.yd - a.yd) * (b.frame - a.frame));
      if (frame <= previous) break;
      splits[gate] = frame;
      previous = frame;
    }
    if (!Object.keys(splits).length) return empty('No clear crossing of the 10-yard gate. Include footage past the gate.');
    if (!splits[finish]) warnings.push('Only the early gates had clear crossings. Check the remaining gates manually.');
    if (crowded) warnings.push('Other motion appeared during the run. Review the suggested frames.');
    warnings.push('Experimental motion estimate. Verify the torso crossing at each gate before accepting.');
    const track = path.map(({ frame, x, yd }) => ({ frame, x, yd }));
    // Heuristic quality score only. It is not calibrated against timing gates.
    const confidence = 0.9 * coverage * (1 - crowded / path.length) *
      (0.6 + 0.4 * Object.keys(splits).length * 10 / finish);
    return { splits, confidence, warnings, track };
  }

  async function scan(video, options = {}) {
    const { start, end, fps, playbackFps = fps, timeline, gates, onProgress, signal } = options;
    function check() {
      if (signal && signal.aborted) throw new DOMException('Scan cancelled', 'AbortError');
    }
    check();
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end <= start ||
        !Number.isFinite(fps) || fps <= 0 || !Number.isFinite(playbackFps) || playbackFps <= 0) {
      throw new Error('Select a valid frame range and frame rates.');
    }
    if (!video || !video.videoWidth || !video.videoHeight) throw new Error('Load a video before scanning.');
    const count = timeline?.starts?.length || Math.ceil(video.duration * playbackFps - 1e-7);
    if (Number.isFinite(count) && end >= count) throw new Error('The scan range extends past the video.');
    const scale = Math.min(1, 384 / video.videoWidth, 320 / video.videoHeight);
    const w = Math.round(video.videoWidth * scale), h = Math.round(video.videoHeight * scale);
    if (w < 48 || h < 32) throw new Error('The video is too small for motion analysis.');
    const yards = calibration(gates, w);
    const finish = (gates.length - 1) * 10;
    const intervals = Math.min(end - start, clamp(Math.ceil((end - start) / fps * 15), 12, 96));
    if (intervals < 8) return empty('Include at least nine frames of motion.');
    if ((end - start) / fps / intervals > 0.23) return empty('Trim the clip to one sprint before scanning.');
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true, alpha: false });
    if (!ctx) throw new Error('This browser cannot read video frames.');
    video.pause();
    const frames = Array.from({ length: intervals + 1 }, (_, i) =>
      start + Math.round((end - start) * i / intervals));
    let completed = 0;
    const progress = () => { if (onProgress) onProgress(completed / frames.length); };
    progress();
    async function read(frame) {
      check();
      const settled = await root.SprintMedia.seek(video, frame, playbackFps, timeline);
      if (settled === false) throw new DOMException('Scan interrupted', 'AbortError');
      check();
      ctx.drawImage(video, 0, 0, w, h);
      const pixels = ctx.getImageData(0, 0, w, h).data;
      completed++;
      progress();
      check();
      return pixels;
    }
    const references = new Map();
    for (let j = 0; j < 9; j++) {
      const frame = frames[Math.round(j * intervals / 8)];
      references.set(frame, await read(frame));
    }
    const detect = detector(w, h, background([...references.values()]), yards, finish);
    const samples = [];
    let unstable = 0;
    for (const frame of frames) {
      check();
      const candidates = detect(references.get(frame) || await read(frame));
      if (!candidates) unstable++;
      samples.push({ frame, candidates: candidates || [] });
    }
    if (unstable > samples.length * 0.16) {
      return empty('The background changed too much. Use a fixed camera and steady lighting.');
    }
    return crossings(samples, fps, finish);
  }

  root.SprintVision = Object.freeze({ scan });
})(globalThis);

(function () {
  "use strict";

  const MAX_MOOV_BYTES = 24 * 1024 * 1024;
  const MAX_BOXES = 4096;
  const MAX_FRAMES = 500000;
  const pendingSeeks = new WeakMap();

  function typeAt(view, offset) {
    return String.fromCharCode(...new Uint8Array(view.buffer, view.byteOffset + offset, 4));
  }

  function unsigned64(view, offset) {
    const value = Number(view.getBigUint64(offset));
    if (!Number.isSafeInteger(value)) throw new Error("A movie field exceeds the supported integer range.");
    return value;
  }

  function boxAt(view, offset, available) {
    const type = typeAt(view, offset + 4);
    const size32 = view.getUint32(offset);
    const size = size32 === 1 ? unsigned64(view, offset + 8) : size32 || available;
    const header = (size32 === 1 ? 16 : 8) + (type === "uuid" ? 16 : 0);
    if (size < header || size > available) throw new Error("The movie has a truncated or invalid box.");
    return { type, offset, start: offset + header, end: offset + size, size };
  }

  function children(view, start, end) {
    const boxes = [];
    while (end - start >= 8) {
      if (boxes.length >= MAX_BOXES) throw new Error("The movie contains too many metadata boxes.");
      const box = boxAt(view, start, end - start);
      boxes.push(box);
      start = box.end;
    }
    return boxes;
  }

  function child(view, parent, type) {
    return parent && children(view, parent.start, parent.end).find(box => box.type === type);
  }

  function body(view, box) {
    return new DataView(view.buffer, view.byteOffset + box.start, box.end - box.start);
  }

  async function readMovie(file) {
    if (!file || !Number.isSafeInteger(file.size) || typeof file.slice !== "function") {
      throw new Error("Choose a local MP4 or MOV file.");
    }
    let offset = 0;
    for (let count = 0; count < MAX_BOXES && offset + 8 <= file.size; count += 1) {
      const prefix = new DataView(await file.slice(offset, offset + 16).arrayBuffer());
      const top = boxAt(prefix, 0, file.size - offset);
      if (top.type === "moov") {
        if (top.size > MAX_MOOV_BYTES) throw new Error("The movie metadata exceeds the inspection size limit.");
        return new DataView(await file.slice(offset + top.start, offset + top.end).arrayBuffer());
      }
      offset += top.size;
    }
    throw new Error("No MP4 or MOV movie metadata was found.");
  }

  function trackInfo(view, track) {
    const media = child(view, track, "mdia");
    const handler = child(view, media, "hdlr");
    if (!handler || handler.end - handler.start < 12 || typeAt(view, handler.start + 8) !== "vide") return null;
    const header = child(view, track, "tkhd");
    return {
      track,
      media,
      enabled: !header || header.end - header.start < 4 || Boolean(view.getUint32(header.start) & 1),
      table: child(view, child(view, media, "minf"), "stbl"),
    };
  }

  function clock(view, box) {
    if (!box) return { scale: 0, duration: null };
    const data = body(view, box);
    const version = data.getUint8(0);
    if (version > 1) return { scale: 0, duration: null };
    const scale = data.getUint32(version === 1 ? 20 : 12);
    const units = version === 1 ? data.getBigUint64(24) : BigInt(data.getUint32(16));
    const duration = scale && units <= BigInt(Number.MAX_SAFE_INTEGER) && units !== 0xffffffffn
      ? Number(units) / scale
      : null;
    return { scale, duration };
  }

  function tableReader(view, box, entrySize) {
    const data = body(view, box);
    const count = data.getUint32(4);
    const version = data.getUint8(0);
    if (count > (data.byteLength - 8) / entrySize || version > 1) {
      throw new Error("A movie timing table is incomplete or unsupported.");
    }
    return { data, count, version };
  }

  function sampleCount(view, table) {
    const size = child(view, table, "stsz") || child(view, table, "stz2");
    return size && size.end - size.start >= 12 ? view.getUint32(size.start + 8) : null;
  }

  function decodeTiming(view, box) {
    const { data, count } = tableReader(view, box, 8);
    let frames = 0;
    let units = 0;
    let min = Infinity;
    let max = 0;
    for (let entry = 0; entry < count; entry += 1) {
      const position = 8 + 8 * entry;
      const repeat = data.getUint32(position);
      const delta = data.getUint32(position + 4);
      if (!repeat) continue;
      frames += repeat;
      units += repeat * delta;
      min = Math.min(min, delta);
      max = Math.max(max, delta);
    }
    if (!Number.isSafeInteger(frames) || !Number.isSafeInteger(units)) {
      throw new Error("The movie timing exceeds the supported integer range.");
    }
    return { data, count, frames, units, variable: differentCadence(min, max) };
  }

  function differentCadence(min, max) {
    return max > min && (max - min > 1.000001 || max - min > min * 0.03);
  }

  function compositionTimes(timing, offsets) {
    const positions = new Float64Array(timing.frames);
    let sample = 0;
    let decodedTime = 0;
    let lastPresented = -Infinity;
    let lastDuration = 0;
    let compositionEntry = 0;
    let repeats = 0;
    let offset = 0;
    for (let run = 0; run < timing.count; run += 1) {
      const position = 8 + 8 * run;
      const repeat = timing.data.getUint32(position);
      const delta = timing.data.getUint32(position + 4);
      for (let index = 0; index < repeat; index += 1) {
        while (offsets && !repeats) {
          if (compositionEntry >= offsets.count) throw new Error("The movie composition timing is incomplete.");
          const entry = 8 + 8 * compositionEntry;
          repeats = offsets.data.getUint32(entry);
          offset = offsets.version ? offsets.data.getInt32(entry + 4) : offsets.data.getUint32(entry + 4);
          compositionEntry += 1;
        }
        const presentedTime = decodedTime + offset;
        if (!Number.isSafeInteger(presentedTime)) throw new Error("A presentation time exceeds the supported range.");
        positions[sample] = presentedTime;
        if (presentedTime >= lastPresented) {
          lastPresented = presentedTime;
          lastDuration = delta;
        }
        sample += 1;
        decodedTime += delta;
        repeats -= 1;
      }
    }
    if (offsets && (repeats !== 0 || compositionEntry !== offsets.count)) {
      throw new Error("The movie composition timing has extra entries.");
    }
    positions.sort();
    return { positions, end: lastPresented + lastDuration };
  }

  function editList(view, track, movieClock) {
    const box = child(view, child(view, track, "edts"), "elst");
    if (!box) return [];
    const version = view.getUint8(box.start);
    const width = version === 1 ? 20 : 12;
    const { data, count } = tableReader(view, box, width);
    if (!count) return [];
    if (!movieClock.scale || count > 1024) throw new Error("The movie edit list cannot be mapped to playback.");
    const edits = [];
    for (let index = 0; index < count; index += 1) {
      const entry = 8 + index * width;
      const duration = version === 1 ? unsigned64(data, entry) : data.getUint32(entry);
      const mediaStart = version === 1 ? Number(data.getBigInt64(entry + 8)) : data.getInt32(entry + 4);
      const rate = data.getInt32(entry + width - 4) / 65536;
      if (!Number.isSafeInteger(mediaStart) || mediaStart < -1 || rate < 0) {
        throw new Error("The movie uses an unsupported edit rate or start time.");
      }
      edits.push({ duration: duration / movieClock.scale, mediaStart, rate });
    }
    return edits;
  }

  function atOrBefore(values, time) {
    let low = 0;
    let high = values.length;
    while (low < high) {
      const middle = Math.floor((low + high) / 2);
      if (values[middle] <= time) low = middle + 1;
      else high = middle;
    }
    return low - 1;
  }

  function presentationTimeline(samples, edits, scale) {
    const { positions, end: sampleEnd } = samples;
    const starts = [];
    const ends = [];
    let editStart = 0;
    let min = Infinity;
    let max = 0;
    if (!edits.length) edits = [{ duration: sampleEnd / scale, mediaStart: 0, rate: 1 }];
    for (const edit of edits) {
      const editEnd = editStart + edit.duration;
      if (edit.mediaStart >= 0 && edit.duration > 0) {
        const first = Math.max(0, atOrBefore(positions, edit.mediaStart));
        const mediaEnd = edit.mediaStart + edit.duration * scale * edit.rate;
        if (edit.rate === 0 && positions[first] <= edit.mediaStart && edit.mediaStart < sampleEnd) {
          starts.push(editStart);
          ends.push(editEnd);
        } else if (edit.rate > 0) {
          for (let frame = first; frame < positions.length && positions[frame] < mediaEnd - 1e-7; frame += 1) {
            const sampleStart = Math.max(positions[frame], edit.mediaStart);
            const nextSample = positions[frame + 1] ?? sampleEnd;
            const sampleStop = Math.min(nextSample, mediaEnd);
            if (sampleStop <= sampleStart + 1e-7) continue;
            if (starts.length >= MAX_FRAMES) throw new Error("The edited frame map exceeds the inspection limit.");
            const start = editStart + (sampleStart - edit.mediaStart) / (scale * edit.rate);
            const stop = Math.min(editEnd, editStart + (sampleStop - edit.mediaStart) / (scale * edit.rate));
            starts.push(start);
            ends.push(stop);
            if (frame > first && frame + 1 < positions.length && sampleStop === nextSample) {
              min = Math.min(min, (stop - start) * scale);
              max = Math.max(max, (stop - start) * scale);
            }
          }
        }
      }
      editStart = editEnd;
    }
    if (!starts.length) throw new Error("The movie has no usable presentation timestamps.");
    return {
      starts: Float64Array.from(starts),
      ends: Float64Array.from(ends),
      end: ends[ends.length - 1],
      variable: differentCadence(min, max),
    };
  }

  function metadataKeys(view, parent) {
    const meta = child(view, parent, "meta");
    if (!meta || meta.end - meta.start < 8) return new Map();
    let boxes = [];
    for (const offset of [0, 4]) {
      try {
        boxes = children(view, meta.start + offset, meta.end);
        if (boxes.some(box => box.type === "keys")) break;
      } catch (_) {
        // QuickTime meta boxes can have either no prefix or a four-byte full-box prefix.
      }
    }
    const keys = boxes.find(box => box.type === "keys");
    const list = boxes.find(box => box.type === "ilst");
    const values = new Map();
    if (!keys || !list || keys.end - keys.start < 8) return values;
    const decoder = new TextDecoder();
    const keyBoxes = children(view, keys.start + 8, keys.end);
    for (const item of children(view, list.start, list.end)) {
      const key = keyBoxes[view.getUint32(item.offset + 4) - 1];
      const value = child(view, item, "data");
      if (!key || !value || key.end - key.start > 256 || value.end - value.start < 8) continue;
      const name = decoder.decode(new Uint8Array(view.buffer, view.byteOffset + key.start, key.end - key.start));
      if (!/(?:capture\.fps|full-frame-rate-playback-intent)$/i.test(name)) continue;
      const data = body(view, value);
      const type = data.getUint32(0) & 0xffffff;
      const size = data.byteLength - 8;
      if (type === 23 && size === 4) values.set(name, data.getFloat32(8));
      else if (type === 24 && size === 8) values.set(name, data.getFloat64(8));
      else if (type === 21 && size === 1) values.set(name, data.getInt8(8));
      else if (type === 21 && size === 2) values.set(name, data.getInt16(8));
      else if (type === 21 && size === 4) values.set(name, data.getInt32(8));
      else if (type === 21 && size === 8) values.set(name, Number(data.getBigInt64(8)));
      else if (type === 22 && size === 1) values.set(name, data.getUint8(8));
      else if (type === 22 && size === 2) values.set(name, data.getUint16(8));
      else if (type === 22 && size === 4) values.set(name, data.getUint32(8));
      else if (type === 22 && size === 8) values.set(name, Number(data.getBigUint64(8)));
      else if (type === 1 && size <= 32) {
        const raw = decoder.decode(new Uint8Array(data.buffer, data.byteOffset + 8, size)).trim();
        if (raw) values.set(name, Number(raw));
      }
    }
    return values;
  }

  async function inspect(file) {
    const result = {
      fps: null, frames: null, duration: null, variable: false, warnings: [],
      captureFps: null, codec: null, slowMotion: false, playbackIntent: null,
      sampleCount: null, timeline: null,
    };
    try {
      const view = await readMovie(file);
      const root = { start: 0, end: view.byteLength };
      const movieClock = clock(view, child(view, root, "mvhd"));
      const tracks = children(view, root.start, root.end)
        .filter(box => box.type === "trak")
        .map(box => trackInfo(view, box))
        .filter(Boolean);
      const track = tracks.find(candidate => candidate.enabled) || tracks[0];
      if (!track) throw new Error("No video track was found in the movie.");
      if (tracks.filter(candidate => candidate.enabled).length > 1) {
        result.warnings.push("The movie has multiple enabled video tracks. Timing describes the first one.");
      }

      const mediaClock = clock(view, child(view, track.media, "mdhd"));
      result.duration = mediaClock.duration || movieClock.duration;
      const descriptions = child(view, track.table, "stsd");
      if (descriptions && descriptions.end - descriptions.start >= 16) {
        result.codec = typeAt(view, descriptions.start + 12);
      }
      const metadataParents = [root, child(view, root, "udta"), track.track, child(view, track.track, "udta")].filter(Boolean);
      for (const parent of metadataParents) {
        try {
          for (const [key, value] of metadataKeys(view, parent)) {
            if (!result.captureFps && key.endsWith("capture.fps") && value > 0 && value < 100000) {
              result.captureFps = value;
            }
            if (result.playbackIntent === null && key.endsWith("full-frame-rate-playback-intent") && (value === 0 || value === 1)) {
              result.playbackIntent = value === 0 ? "slow-motion" : "full-frame-rate";
            }
          }
        } catch (_) {
          // Camera tags are optional. Leave track timing available if a tag is malformed.
        }
      }
      result.slowMotion = result.playbackIntent === "slow-motion";

      const times = child(view, track.table, "stts");
      const timing = times && decodeTiming(view, times);
      const sizes = sampleCount(view, track.table);
      if (child(view, root, "mvex")) {
        result.warnings.push("This fragmented MP4 has timing outside the movie header. Enter its playback FPS if known.");
      } else if (!timing || !timing.frames || !timing.units || !mediaClock.scale) {
        result.sampleCount = sizes || null;
        result.warnings.push("The movie does not provide usable per-frame timing.");
      } else {
        result.frames = timing.frames;
        result.sampleCount = sizes || timing.frames;
        result.duration = timing.units / mediaClock.scale;
        result.fps = result.frames / result.duration;
        result.variable = timing.variable;
        if (sizes && sizes !== timing.frames) {
          result.warnings.push("The movie's sample count and timing table disagree.");
        } else if (timing.frames > MAX_FRAMES) {
          result.warnings.push("This video exceeds the per-frame inspection limit. Frame stepping uses an FPS estimate.");
        } else {
          try {
            const offsets = child(view, track.table, "ctts");
            const samples = compositionTimes(timing, offsets && tableReader(view, offsets, 8));
            const edits = editList(view, track.track, movieClock);
            result.slowMotion ||= edits.some(edit => edit.mediaStart >= 0 && edit.rate > 0 && edit.rate < 1);
            const timeline = presentationTimeline(samples, edits, mediaClock.scale);
            result.timeline = timeline;
            result.frames = timeline.starts.length;
            const displayedDuration = timeline.ends.reduce((total, stop, index) => total + (stop - timeline.starts[index]), 0);
            result.duration = edits.length ? edits.reduce((total, edit) => total + edit.duration, 0) : timeline.end;
            result.fps = result.frames / displayedDuration;
            result.variable = timeline.variable || timing.variable;
            if (!edits.length && result.frames !== timing.frames) {
              result.warnings.push("Some encoded samples share a presentation time or fall outside playback.");
            }
          } catch (error) {
            result.warnings.push("Exact frame positions are unavailable. " + error.message);
          }
        }
      }
    } catch (error) {
      result.warnings.push(error instanceof RangeError ? "The movie contains incomplete timing metadata." : error.message);
    }

    if (result.variable) result.warnings.push("The playback frame intervals vary. The reported FPS is an average.");
    if (result.slowMotion) result.warnings.push("The movie signals slow-motion playback. Confirm the original camera FPS separately.");
    if (result.captureFps && result.fps && result.captureFps > result.fps * 1.05) {
      result.warnings.push("The camera capture FPS tag is higher than the playback FPS. Verify how the export handles recorded frames.");
    }
    if (Math.max(result.fps || 0, result.captureFps || 0) >= 100) {
      result.warnings.push("High-FPS clips may skip visible frames during playback or take longer to seek. Pause and step to check individual frames.");
    }
    if (/^(hvc1|hev1|dvhe|dvh1|apch|apcn|apcs|apco|ap4h|ap4x)$/.test(result.codec || "")) {
      result.warnings.push("Browser decoding for this video codec depends on the device. See the video conversion guide if the file will not play.");
    }
    return result;
  }

  function codecError(video) {
    const code = video.error && video.error.code;
    if (code === 1) return "Video loading was interrupted.";
    if (code === 2) return "The browser could not read the video.";
    if (code === 3) return "The browser could not decode this video. Try an H.264 MP4 copy.";
    if (code === 4) return "This browser does not support the file's video format or codec. Try an H.264 MP4 copy.";
    return "The browser could not load this video.";
  }

  function countFromDuration(duration, fps) {
    return Number.isFinite(duration) && duration > 0 && Number.isFinite(fps) && fps > 0
      ? Math.max(1, Math.ceil(duration * fps - 1e-7))
      : 0;
  }

  function frame(video, fps, timeline) {
    const current = Number.isFinite(video.currentTime) ? video.currentTime : 0;
    if (timeline && timeline.starts.length) return Math.max(0, atOrBefore(timeline.starts, current + 1e-7));
    const count = countFromDuration(video.duration, fps);
    if (!Number.isFinite(fps) || fps <= 0) return 0;
    const index = Math.max(0, Math.floor(current * fps + 1e-7));
    return count ? Math.min(count - 1, index) : index;
  }

  function seek(video, requestedFrame, fps, timeline) {
    const count = timeline?.starts.length || countFromDuration(video.duration, fps);
    if (video.error) return Promise.reject(new Error(codecError(video)));
    if (!Number.isFinite(requestedFrame) || !count || !Number.isFinite(video.duration) || video.duration <= 0) {
      return Promise.reject(new Error("Load a video and set its playback FPS before seeking."));
    }
    const index = Math.max(0, Math.min(count - 1, Math.trunc(requestedFrame)));
    const start = timeline ? timeline.starts[index] : index / fps;
    const stop = Math.min(video.duration, timeline ? timeline.ends[index] : (index + 1) / fps);
    if (stop <= start) return Promise.reject(new Error("This frame is outside the browser's video duration."));
    const target = start + (stop - start) / 2;
    const previous = pendingSeeks.get(video);
    if (previous) previous();
    video.pause();
    if (!video.seeking && Math.abs(video.currentTime - target) < 1e-7) return Promise.resolve(true);

    return new Promise((resolve, reject) => {
      let timer;
      function finish(error, settled) {
        clearTimeout(timer);
        video.removeEventListener("seeked", ready);
        video.removeEventListener("error", failed);
        video.removeEventListener("emptied", interrupted);
        pendingSeeks.delete(video);
        if (error) reject(error);
        else resolve(settled);
      }
      function ready() {
        if (!video.seeking) finish(null, true);
      }
      function failed() { finish(new Error(codecError(video)), false); }
      function interrupted() { finish(null, false); }
      pendingSeeks.set(video, interrupted);
      video.addEventListener("seeked", ready);
      video.addEventListener("error", failed);
      video.addEventListener("emptied", interrupted);
      timer = setTimeout(() => finish(new Error("The browser did not finish seeking to this frame."), false), 5000);
      try {
        video.currentTime = target;
      } catch (error) {
        finish(error, false);
      }
    });
  }

  globalThis.SprintMedia = Object.freeze({ inspect, seek, frame, codecError });
})();

const assert = require("node:assert/strict");
const { execFileSync, spawnSync } = require("node:child_process");
const { mkdtemp, readFile, rm } = require("node:fs/promises");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const test = require("node:test");

require("../src/media.js");
const media = globalThis.SprintMedia;
const ffmpegAvailable = spawnSync("ffmpeg", ["-version"]).status === 0;

async function fixture(t, filename, sourceRate, outputOptions = []) {
  const directory = await mkdtemp(join(tmpdir(), "sprint-media-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const path = join(directory, filename);
  execFileSync("ffmpeg", [
    "-hide_banner", "-loglevel", "error",
    "-f", "lavfi", "-i", `testsrc2=s=96x64:r=${sourceRate}:d=1`,
    "-c:v", "libx264", "-threads", "1", "-bf", "2", "-pix_fmt", "yuv420p", ...outputOptions, path,
  ]);
  return readFile(path);
}

function closeTo(value, expected, tolerance = 0.00001) {
  assert.ok(Math.abs(value - expected) < tolerance, `expected ${value} to be close to ${expected}`);
}

test("reads fractional-rate MP4 presentation timing without loading media data", { skip: !ffmpegAvailable }, async t => {
  const bytes = await fixture(t, "native.mp4", "30000/1001");
  const file = new Blob([bytes]);
  const reads = [];
  const tracked = {
    size: file.size,
    slice(start, stop) {
      reads.push([start, Math.min(stop, file.size)]);
      return file.slice(start, stop);
    },
  };
  const result = await media.inspect(tracked);
  assert.equal(result.codec, "avc1");
  assert.equal(result.frames, 30);
  assert.equal(result.sampleCount, 30);
  assert.equal(result.variable, false);
  assert.deepEqual(result.warnings, []);
  closeTo(result.fps, 30000 / 1001);
  closeTo(result.duration, 1.001);
  for (const [index, start] of result.timeline.starts.entries()) {
    closeTo(start, index * 1001 / 30000);
  }
  const mdatPayload = bytes.indexOf("mdat") + 4;
  const moovHeader = bytes.indexOf("moov") - 4;
  assert.ok(moovHeader - mdatPayload > 1024);
  assert.ok(reads.every(([start, stop]) => stop <= mdatPayload + 8 || start >= moovHeader));
  assert.ok(reads.reduce((sum, [start, stop]) => sum + stop - start, 0) < bytes.length / 2);
});

test("reads camera tags and a high-rate MOV", { skip: !ffmpegAvailable }, async t => {
  const bytes = await fixture(t, "camera.mov", 120, [
    "-movflags", "use_metadata_tags+faststart",
    "-metadata", "com.android.capture.fps=240",
    "-metadata", "com.apple.quicktime.full-frame-rate-playback-intent=0",
  ]);
  const result = await media.inspect(new Blob([bytes]));
  assert.equal(result.frames, 120);
  closeTo(result.fps, 120);
  assert.equal(result.captureFps, 240);
  assert.equal(result.slowMotion, true);
  assert.equal(result.playbackIntent, "slow-motion");
  assert.ok(result.warnings.some(warning => warning.includes("High-FPS")));
  assert.ok(result.warnings.some(warning => warning.includes("higher than the playback FPS")));
});

test("maps variable-rate presentation timestamps and labels the average FPS", { skip: !ffmpegAvailable }, async t => {
  const bytes = await fixture(t, "variable.mp4", 20, [
    "-vf", "select='not(mod(n,3))+eq(mod(n,7),0)'", "-fps_mode", "vfr",
  ]);
  const result = await media.inspect(new Blob([bytes]));
  const expected = [0, 3, 6, 7, 9, 12, 14, 15, 18].map(frame => frame / 20);
  assert.equal(result.frames, expected.length);
  assert.equal(result.variable, true);
  assert.ok(result.warnings.some(warning => warning.includes("average")));
  for (const [index, value] of expected.entries()) {
    closeTo(result.timeline.starts[index], value);
    assert.equal(media.frame({ currentTime: value + 0.01 }, 20, result.timeline), index);
  }
});

test("retains an empty edit before the first displayed frame", { skip: !ffmpegAvailable }, async t => {
  const bytes = await fixture(t, "offset.mp4", 20, [
    "-output_ts_offset", "0.2", "-avoid_negative_ts", "disabled",
  ]);
  const result = await media.inspect(new Blob([bytes]));
  assert.equal(result.frames, 20);
  assert.equal(result.variable, false);
  closeTo(result.duration, 1.2);
  closeTo(result.fps, 20);
  closeTo(result.timeline.starts[0], 0.2);
  closeTo(result.timeline.ends[19], 1.2);
});

test("reports missing timing in fragmented or invalid local files", { skip: !ffmpegAvailable }, async t => {
  const bytes = await fixture(t, "fragmented.mp4", 30, ["-movflags", "empty_moov+frag_keyframe"]);
  const fragmented = await media.inspect(new Blob([bytes]));
  assert.equal(fragmented.timeline, null);
  assert.equal(fragmented.fps, null);
  assert.ok(fragmented.warnings.some(warning => warning.includes("fragmented")));
  const invalid = await media.inspect(new Blob(["this is not an MP4"]));
  assert.equal(invalid.fps, null);
  assert.equal(invalid.timeline, null);
  assert.ok(invalid.warnings.length > 0);
});

class FakeVideo extends EventTarget {
  constructor(duration = 1) {
    super();
    this.duration = duration;
    this.time = 0;
    this.seeking = false;
  }

  get currentTime() { return this.time; }

  set currentTime(value) {
    this.time = value;
    this.seeking = true;
  }

  pause() { this.paused = true; }

  finish() {
    this.seeking = false;
    this.dispatchEvent(new Event("seeked"));
  }
}

test("seeks to interior positions, clamps endpoints, and advances adjacent high-rate frames", async () => {
  const video = new FakeVideo();
  const first = media.seek(video, 0, 240);
  assert.equal(video.paused, true);
  closeTo(video.currentTime, 0.5 / 240);
  assert.equal(media.frame(video, 240), 0);
  const second = media.seek(video, 1, 240);
  assert.equal(await first, false);
  closeTo(video.currentTime, 1.5 / 240);
  video.finish();
  assert.equal(await second, true);
  assert.equal(media.frame(video, 240), 1);
  const last = media.seek(video, 500, 240);
  closeTo(video.currentTime, 239.5 / 240);
  video.finish();
  await last;
  assert.equal(media.frame(video, 240), 239);
  video.currentTime = 1;
  assert.equal(media.frame(video, 240), 239);
});

test("seeks inside the actual sample even when there is a gap before the next frame", async () => {
  const video = new FakeVideo();
  const timeline = { starts: [0, 0.4], ends: [0.1, 0.6] };
  const first = media.seek(video, 0, 30, timeline);
  closeTo(video.currentTime, 0.05);
  video.finish();
  await first;
  const second = media.seek(video, 1, 30, timeline);
  closeTo(video.currentTime, 0.5);
  video.finish();
  await second;
  assert.equal(media.frame(video, 30, timeline), 1);
});

test("rejects media loading failures and unreadable seek targets", async () => {
  const video = new FakeVideo();
  const seek = media.seek(video, 0, 30);
  video.error = { code: 3 };
  video.dispatchEvent(new Event("error"));
  await assert.rejects(seek, /could not decode/);
  await assert.rejects(media.seek(new FakeVideo(), 0, 0), /playback FPS/);
});

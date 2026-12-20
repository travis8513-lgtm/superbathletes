# Assisted split review

Use this experimental scan to find frames worth reviewing in a **fixed side-view clip of one runner**. Movement alone can trigger suggestions. A moving object, shadow or another person can fool it. Check each crossing visually before accepting a time.

## Recording and review

1. Set a stationary camera far enough away to see the start, every measured 10-yard gate and several strides beyond the finish. Keep the runner in the same lane and the camera level. Use even light, contrast between clothing and background and a clear view of the torso.
2. Identify the first movement frame manually. Confirm the original camera rate and the playback rate. An export with missing or duplicated frames can distort times even when playback looks smooth.
3. Set the horizontal position of each gate **in running order**, starting at zero yards. Use the point where each gate meets the running lane. Either direction works. A single horizontal position only represents a vertical line in the image. Camera angle and changes in lane depth can introduce parallax.
4. Include footage after the finish. Trim out unrelated motion and long pauses. The scan needs to see the runner on both sides of a gate.
5. Step through nearby frames to check the actual torso crossing. The scan follows the middle of the moving upper shape, which can cross later than the leading edge of the torso. Use the same visual criterion on every run. Enter uncertain splits manually.

The module has no upload, storage or save operation. It does not locate cones, identify an athlete, classify left and right feet, detect ground contact or determine the start. Keep those annotations manual. A full-course view often has too few shoe pixels to establish foot contact.

## How suggestions work

- The scanner samples up to 97 frames over the selected interval. It seeks by media presentation position and estimates elapsed capture time from the frame difference divided by the configured capture rate.
- Nine samples form a per-channel median background. Each image is scaled to fit 384 × 320 pixels. After estimating a uniform exposure offset, the scanner groups changed pixels and filters shapes by size and proportions.
- A path must start near the first gate. It links candidate positions using elapsed time, direction, vertical movement and changes in height. Horizontal positions convert to approximate yards by linear interpolation between adjacent gates.
- A crossing needs a pair of positions bracketing the gate, no more than one intervening missing sample and a gap of at most 0.25 seconds. The scanner interpolates and rounds to the nearest source frame. It stops at the first unsupported gate.
- Excessive scene changes, competing shapes or a fragmented path can leave no suggestions. Mild panning, repeated motion, blur, compression, occlusion, shadows or unusual perspective can evade these checks.
- The quality score combines track coverage, competing motion and how many gates were reached. The score tops out at 0.90 and has no statistical interpretation. It cannot establish timing accuracy or identify a person.

## Integration

Load `src/media.js` and `src/vision.js` as ordinary scripts. The caller owns the video during scanning. Pause other seek controls and restore the previous frame on completion if desired. Here is a 40-yard example with an inclusive range of zero-based frames.

```js
const controller = new AbortController();
const result = await SprintVision.scan(video, {
  start: 30, end: 690, fps: 120, playbackFps: 30,
  timeline: metadata.timeline,
  gates: [0.08, 0.31, 0.50, 0.68, 0.86],
  onProgress: fraction => { progress.value = fraction; },
  signal: controller.signal
});
```

Use the timeline from `SprintMedia.inspect` if available. Gate values are fractions of the decoded image width, excluding any letterboxing added by the player. The example assumes a 120 fps recording preserved frame by frame in a 30 fps file. The scan pauses the video and seeks in two passes. Progress counts frames read. Calling `controller.abort()` cancels the scan at a frame boundary.

| Result field | Meaning |
| --- | --- |
| `splits` | Absolute zero-based frame numbers keyed by yards, starting at 10. Empty when the scan cannot propose a crossing. |
| `track` | Sampled positions with `frame`, normalized `x` and approximate `yd`. Positions can extend before zero or past the final gate. |
| `confidence` | Heuristic quality score from zero to one. Zero when suggestions are withheld. |
| `warnings` | Review guidance or reasons for withholding suggestions. |

Invalid inputs, decoding and canvas errors reject the promise. Cancellation and superseded seeks reject with `AbortError`. Clear pending suggestions whenever the clip, gates, frame rates or start frame change. Keep review and saving separate from scanning.

## Verification limits

Run `node --test tests/vision.test.cjs` from the project directory. The synthetic tests use a simulated video and canvas. They exercise both directions, unequal gate spacing, different playback and capture rates, occlusion, a partial finish, still footage, camera movement, competing subjects, reversed calibration, cancellation and input errors.

A separate development check used FFmpeg to encode and decode a moving rectangle in H.264 at 60 fps. All four gates in each direction were within one frame of their programmed crossing, using simulated browser media events. These checks do not establish accuracy on athlete footage or on a particular browser. Before relying on results, compare suggested and manually reviewed frames on representative real recordings and record missed gates and false suggestions as well as timing differences.

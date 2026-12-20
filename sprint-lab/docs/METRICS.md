# Reading a sprint analysis

Use the same measured course, start cue, body point at each line and camera setup across attempts. For a first-movement start, pick the first visible movement each time. A start triggered by a signal includes the delay before movement. Comparing these conventions can make the same performance look different. Verify any suggested crossing in the original video.

## Timing and precision

The engine accepts 10, 20, 30 and 40 yard runs. Frames start at zero. Use the physical capture rate for the measured frames. For a clip captured at 120 frames per second and played at 30, 240 original frame intervals represent 2 seconds on the track. If frames were duplicated, dropped, resampled or recorded at a variable rate, a single rate may be inaccurate. Verify the recording and the frame mapping before comparing small changes.

One frame lasts 1,000 divided by capture fps in milliseconds. At 120 fps this is about 8.3 ms. If each endpoint shifts by one frame in opposite directions, the duration changes by about 16.7 ms. Camera angle and inconsistent marking can add further error. Extra digits in an export help reproduce arithmetic. They do not establish measurement accuracy.

| Result | Calculation and interpretation |
| --- | --- |
| Time | Finish frame minus start frame, divided by capture fps, in seconds. |
| Split time | Elapsed seconds from the start to this line. |
| Section time | Seconds between consecutive 10 yd lines. The first section begins at the start. |
| Average speed | Yards divided by seconds, multiplied by 3,600 / 1,760 for mph. |
| Fastest 10 yd average | Highest available section speed. The earliest section wins a tie. Missing sections can hide a faster interval. |
| Reference error | Video elapsed seconds minus the supplied cumulative reference seconds. Positive means the video time is longer. |

A reference must use the same start and crossing conventions. A single comparison shows the difference on that run. It cannot establish accuracy for other athletes, recordings or cameras. A missing intermediate mark leaves both adjacent sections blank while a valid finish time remains usable. Conflicting interior marks are excluded. Marks can be entered in any order.

## Footwork

Mark each landing at first visible contact and toe-off at the first frame clear of the ground. Include every alternating footfall in the sequence you want to analyze. The engine orders the rows by landing frame and keeps the original zero-based input index in `sourceIndex`. Counts refer to marked events only.

| Result | How to read it |
| --- | --- |
| Contact | Time from landing until toe-off in milliseconds. Left and right values average valid contacts on each side. |
| Flight | Time from this toe-off to the next opposite-foot landing in milliseconds. Zero means both events share a frame. A final contact has no subsequent flight measurement. |
| Cadence | Number of usable consecutive steps divided by the sum of those landing-to-landing intervals in seconds. |
| Step length | Difference in down-track yards between the current and previous landing positions. The first landing has no preceding position. |
| Step speed | Step length divided by seconds between the two landings, converted to mph. |
| Fastest measured step | Maximum average speed across alternating landing pairs with two supplied positions. Both this result and the fastest section describe intervals. Instantaneous top speed is unknown. |

To measure step positions, use the same down-track reference and body point each time. Use hip positions for body displacement or foot placements for foot-to-foot length. Do not mix the two conventions in one trial. Without a supplied position, the engine estimates distance by assuming constant speed between the nearest surrounding timing marks. It never projects beyond them. A 30 yd gap between marks uses the average for that entire gap. This can mask changes in speed and produce similar estimates across many steps. A line-crossing estimate may also differ from a shoe position. Treat mixed intervals as approximate.

A row's `positionEstimated` describes its yard value. Its `estimated` flag also covers a step calculation using a previous estimated position. `stepLengthEstimated` flags any such interval in the mean. The measured step maximum excludes estimates. The engine cannot verify how a supplied position was collected.

Only valid durations enter means. Duplicate contacts, reversed markers, same-foot neighbors and out-of-range positions prompt review. Missing toe-offs leave contact and following flight blank. A valid toe-off may occur after the finish if the landing was in the run and the footage continues. Missing steps can still escape detection, so check the video before interpreting the averages.

## Comparing runs

Differences are current minus comparison. A negative time difference means a faster time. Whole-run differences require equal distances. Shared 10 yd sections are available across distances. For a fair comparison, check course, wind, surface and timing convention, and compare measured step lengths with measured ones.

The sprint profile describes one recording. With a complete set of sections, the engine compares the last 10 yd time with the fastest earlier section. Its tolerance is the larger of two frames or 3% of that earlier time. These are display rules chosen for the app.

- **Building speed** means the last section was faster by more than the tolerance.
- **Early peak** means the last section was slower by more than the tolerance.
- **Steady finish** means the difference was within tolerance.
- **Short sprint** means only one 10 yd section was planned. **Incomplete** means a necessary mark is missing.

These labels capture a pattern in the available times. They cannot identify the cause, assess technique automatically or predict performance. A faster final section can follow a slower middle section.

## Personal goals and coaching

The first timed run establishes a baseline for an athlete at one distance. The default suggestion subtracts the larger of 1% of that time or one capture frame, then rounds down to a hundredth of a second. For a 5.00 s run filmed at 120 fps, the suggestion is 4.95 s. A 4.97 s run keeps that goal and shows 60% progress. Reaching 4.95 s creates a new suggestion of 4.90 s. Slower runs leave earned goals intact. The 1% step is a planning preference without a timeline or expected rate of improvement.

A manual goal stays visible when achieved. A separate next suggestion continues the automatic progression. Progress tracks the fraction of the initial baseline-to-goal gap closed by the best time, capped at 99% until the full-precision time meets the goal. A displayed time rounded to the goal may still fall just short. Confirm close results by reviewing both marks.

Coaching cards suggest one experiment at a time. They can highlight a section that slowed by more than the sum of one frame from each compared clip. Use the same cue on a comparable run and review its effect with a coach. Adapt cues to the athlete's experience and abilities. The app prescribes no training load or age-based standard. The starting and arm-action cues draw on [Athletics Ireland's Run, Jump, Throw coaching notes](https://www.athleticsireland.ie/wp-content/uploads/2025/09/Run-Jump-Throw-Series-All-Notes_compressed.pdf), especially the drive phase and maximum speed sections.

## Developer reference

Load `src/engine.js` to expose `globalThis.SprintEngine` in a browser or Node. The four functions leave input records unchanged. Missing calculated fields use `null`.

- `analyze(run)` returns timing, footwork, profile and review issues. The optional positive integer `run.frames` bounds every frame index to the clip.
- `compare(run, otherRun)` returns signed differences in the units above.
- `goals(run, history, manual)` accepts raw runs, plus a target in seconds or an object keyed by distance for this athlete. The current run counts once. Other records must have matching athlete ID and distance. The engine excludes later dates and duplicate IDs. Use ISO dates and consistent creation timestamps for same-day ordering. Without timestamps, same-day records follow input order with the current attempt last. The caller selects which timed runs to include in history.
- `coach(run, history, manual)` returns short cards with `title` and `detail`.

Run `node --test tests/engine.test.cjs` from the project root to check the examples, invalid inputs and progression rules.

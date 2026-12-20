# Local pose-assisted sprint review

This optional desktop helper proposes frames for review in the sprint app. It processes one athlete in a fixed, side-on clip, in either direction, over a marked 10, 20, 30 or 40 yd course. Initial setup downloads free Python packages and a model. After setup, calibration and inference run on the computer and can work offline. The review JSON contains the video filename, dimensions, timing information and proposed events. It contains no video frames. Choose where to share or save it.

## Set up once

Install 64-bit Python 3.11 for your computer. Open a terminal in the extracted `pose` folder. The pinned MediaPipe wheel supports Windows x86-64 and macOS 11+ on Intel and Apple silicon. Use a desktop session for the marker window. Setup does not require a Google account, access token or paid subscription.

**macOS (Terminal)**

```sh
python3.11 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
curl -fL 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task' -o pose_landmarker_full.task
```

**Windows (Command Prompt)**

```bat
py -3.11 -m venv .venv
.venv\Scripts\activate.bat
python -m pip install -r requirements.txt
curl.exe -fL "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task" -o pose_landmarker_full.task
```

When reopening your terminal, activate the same environment again. The download is Google's full float16 v1 bundle (9,398,198 bytes). You can also download it in a browser and save it alongside the scripts. [Official model bundle](https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task) · [MediaPipe Python task documentation and landmark map](https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker/python) · [Python package and supported wheels](https://pypi.org/project/mediapipe/0.10.21/)

## Analyze a clip

1. Use the same, untrimmed, constant-frame-rate local clip for the helper and browser. Keep every physical capture frame once, including several frames past the finish. Camera panning, cuts, speed ramps and blended or dropped frames break the calibration or time mapping. Record all markers at ground level along the runner's lane and keep one athlete in view. A cone several feet nearer the camera can shift the inferred distance.
2. In the browser review the clip and note the zero-based start frame using your chosen start convention. Find the actual capture FPS in the camera recording settings. For example, 240 fps capture saved at 30 fps playback still uses `--fps 240` **if all capture frames survive the export**. The helper measures playback FPS from the file and uses it for seeking. Missing physical frames or retiming cannot be recovered from a nominal FPS.
3. From your activated terminal, run the two commands below. Replace the filename, distance, physical capture rate and frame numbers with yours. Paths containing spaces need quotation marks. Choose a fresh output name for a second analysis.

```sh
python calibrate.py "run.mp4" --fps 240 --distance 40 --start 62 --frame 15 --suggest-markers --output calibration.json
python analyze.py "run.mp4" calibration.json --model pose_landmarker_full.task --suggest-markers --overlay --output review.json
```

4. In the marker window, click the ground at 0, 10, 20, 30 and 40 yd in race order (stop at your chosen finish). Click the base on the runner's lane line, wherever possible. Yellow circles propose possible orange cone bases. Each green point records your actual click. Press **U** to undo, **Enter** to save, or **Esc** to cancel. Pick any `--frame` showing the fixed markers clearly. Omitting `--suggest-markers` allows manual selection of any color or shape.
5. Open the same clip, import `review.json` in the sprint app and inspect every event. Check each proposed landing and release by stepping backward and forward, and correct or add missed contacts before saving. Check hip-based splits against your chosen crossing convention. Count missing and extra events on several representative clips before relying on aggregate metrics.

### How proposals work

MediaPipe tracks body landmarks over consecutive source frames. Frames with multiple detected people, low-confidence hips or implausible hip jumps are skipped. Each foot needs visible, present ankle, heel and toe landmarks inside the image. The helper estimates local ground height and along-course yardage by interpolating between adjacent confirmed ground markers. Height above the ground is scaled by hip height in the image. A candidate step needs an airborne lead-in, consecutive low observations with limited horizontal movement, and a sustained return to airborne. Reported `contact` is the first qualifying low frame. Reported `off` is the first qualifying airborne frame. Each split uses the first forward hip-midpoint crossing of the marker's x coordinate, confirmed on the next frame. Yardage and timing proposals require visual review.

A clipped or uncertain interval yields no proposed contact. The initial push-off usually lacks an airborne lead-in. Steps near the finish can be omitted when the landing or release falls beyond the calibrated window. Occlusion, tiny feet, perspective, motion blur, moving cones and left/right limb swaps can cause omissions and false detections. Coverage counts describe frames that passed the landmark checks. They do not estimate event accuracy. A contact proposal is an image-based estimate of visible support. No force, pressure, or gait pathology is measured.

### Calibration and output formats

For headless use, prepare calibration JSON manually. Both coordinates run from 0 to 1 in the displayed upright video, with (0, 0) at the top left. The example below describes a 10 yd clip. Add one point every 10 yd for longer runs.

```json
{"fps":120,"distance":10,"start":24,"markers":[
  {"yd":0,"x":0.12,"y":0.82},
  {"yd":10,"x":0.88,"y":0.84}
]}
```

The app imports the versioned `sprint-pose-review/v1` object. Its `run` holds `fps`, `playbackFps`, `distance`, `start`, `splits` keyed by cumulative yardage and `steps` with `foot`, `contact`, `off` and `yd`. The remaining fields identify the video, summarize usable frame counts, list review warnings, and optionally give unassigned marker candidates with normalized x/y coordinates on the start frame. Missing splits are omitted. All frame indices start at zero. Step length needs consecutive ground positions and reviewing all intervening contacts.

### Joint overlay

The optional `--overlay` flag includes 14 body points per accepted frame with nulls for missing points. It omits the face. The reviewer shows only available landmarks on their matching frame without filling gaps. Importing keeps the overlay in memory until you switch runs. Reapply the JSON to restore it. Treat the file as private athlete data and remove it under the same retention policy as the clip.

## Verification

Run `python -B -m unittest -v test_signals` inside this folder. The tests cover course direction, interpolation, confidence gaps, stationary ground contact, sliding feet, incomplete intervals, and nonuniform timing. The pinned desktop inference path was also smoke-tested on Linux with the full model and a 20-frame constant-rate clip of a stationary pose. This verifies decoding, inference and JSON output. Real sprint event error, camera placement tolerances and agreement with manual labels remain unmeasured.

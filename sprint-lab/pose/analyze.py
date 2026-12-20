"""Suggest sprint frames with the local MediaPipe Tasks video API."""
import argparse
from contextlib import contextmanager
import json
import math
from pathlib import Path
import sys

from signals import Course, Point, check_time, contact_steps, crossings, foot_sample


@contextmanager
def open_video(cv2, path):
    if not path.is_file():
        raise ValueError(f"Video file not found: {path}")
    # A local filesystem path prevents OpenCV from treating the input as a network stream.
    capture = cv2.VideoCapture(str(path.resolve()), cv2.CAP_FFMPEG)
    try:
        if not capture.isOpened():
            raise ValueError("Cannot decode this video. Try an MP4/H.264 export with original frames.")
        capture.set(cv2.CAP_PROP_ORIENTATION_AUTO, 1)
        yield capture
    finally:
        capture.release()


def save_new(path, data):
    with path.open("x", encoding="utf-8") as f:
        json.dump(data, f, indent=2, allow_nan=False)
        f.write("\n")


def landmark(points, index, minimum=.65):
    p = points[index]
    if any(a is None or not math.isfinite(a) or a < minimum for a in (p.presence, p.visibility)):
        return None
    if not (0 <= p.x <= 1 and 0 <= p.y <= 1):
        return None
    return Point(p.x, p.y)


def orange_candidates(cv2, bgr, frame):
    """Color and convex-outline proposals for bright orange course cones."""
    import numpy as np
    h, w = bgr.shape[:2]
    hsv = cv2.cvtColor(bgr, cv2.COLOR_BGR2HSV)
    mask = cv2.inRange(hsv, np.array([3, 120, 100]), np.array([26, 255, 255]))
    contours, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    found = []
    for contour in contours:
        area = cv2.contourArea(contour)
        if not max(8, .000012 * w*h) <= area <= .03 * w*h:
            continue
        x, y, width, height = cv2.boundingRect(contour)
        if not .22 <= width / height <= 3 or not .22 <= area / (width * height) <= .95:
            continue
        found.append((area, {"frame": frame, "x": (x + (width-1)/2)/(w-1),
                             "y": (y + height-1)/(h-1)}))
    return [c for _, c in sorted(found, key=lambda t: -t[0])[:24]]


def analyze(args):
    import cv2
    import mediapipe as mp

    data = json.loads(args.calibration.read_text(encoding="utf-8-sig"))
    course = Course(data)
    if not args.model.is_file():
        raise ValueError("Download the model bundle first and supply its local .task path.")
    options = mp.tasks.vision.PoseLandmarkerOptions(
        base_options=mp.tasks.BaseOptions(model_asset_path=str(args.model.resolve())),
        running_mode=mp.tasks.vision.RunningMode.VIDEO, num_poses=2,
        min_pose_detection_confidence=.6, min_pose_presence_confidence=.6,
        min_tracking_confidence=.6)
    overlay = {}
    hips = []
    feet = {"L": [], "R": []}
    markers = []
    previous_hip = None
    previous_index = None
    rejected_people = 0
    first_ms = last_ms = 0
    with open_video(cv2, args.video) as cap, mp.tasks.vision.PoseLandmarker.create_from_options(options) as pose:
        playback = cap.get(cv2.CAP_PROP_FPS)
        if not math.isfinite(playback) or not 1 <= playback <= 500:
            raise ValueError("Encoded playback FPS is missing or unsupported.")
        declared = cap.get(cv2.CAP_PROP_FRAME_COUNT)
        while True:
            ok, image = cap.read()
            if not ok:
                break
            idx = len(hips)
            if idx == 0:
                height, width = image.shape[:2]
                if min(height, width) < 2:
                    raise ValueError("Video frame is too small.")
                bound = data.get("video")
                if bound and (bound.get("name"), bound.get("width"), bound.get("height")) != (
                        args.video.name, width, height):
                    raise ValueError("Calibration belongs to a different video name or geometry.")
            if image.shape[:2] != (height, width):
                raise ValueError("Frame dimensions change within the clip.")
            ms = cap.get(cv2.CAP_PROP_POS_MSEC)
            if not idx:
                first_ms = ms
            check_time(idx, ms, first_ms, last_ms, playback)
            last_ms = ms
            hips.append(None)
            for trace in feet.values():
                trace.append(None)
            if idx < course.start:
                continue
            if idx == course.start and args.suggest_markers:
                markers = orange_candidates(cv2, image, idx)
            rgb = cv2.cvtColor(image, cv2.COLOR_BGR2RGB)
            # Use the encoded clock only for ordering inference, physical FPS for durations.
            result = pose.detect_for_video(mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb),
                                           round(ms - first_ms))
            if len(result.pose_landmarks) != 1:
                rejected_people += len(result.pose_landmarks) > 1
                continue
            points = result.pose_landmarks[0]
            a, b = landmark(points, 23), landmark(points, 24)
            if a is None or b is None:
                continue
            hip = Point((a.x+b.x)/2, (a.y+b.y)/2)
            if previous_hip is not None:
                delta = math.hypot(hip.x - previous_hip.x, hip.y - previous_hip.y)
                limit = min(.28, .035 + 1.8 * (idx - previous_index) / course.fps)
                if delta > limit:
                    continue
            previous_hip, previous_index = hip, idx
            hips[idx] = hip.x
            if args.overlay:
                # No face landmarks.
                row = []
                for j in (11,12,13,14,15,16,23,24,25,26,27,28,31,32):
                    p = landmark(points, j)
                    row.append([round(p.x,5),round(p.y,5)] if p else None)
                overlay[str(idx)] = row
            anchor = course.locate(hip.x)
            if anchor is None or anchor[1] - hip.y < .035:
                continue
            for foot, ids in (("L", (27, 29, 31)), ("R", (28, 30, 32))):
                ankle, heel, toe = [landmark(points, j) for j in ids]
                feet[foot][idx] = foot_sample(course, ankle, heel, toe, anchor[1] - hip.y)
    if len(hips) <= course.start:
        raise ValueError("The video ends before the selected start frame.")
    if declared > 0 and abs(declared - len(hips)) > 1:
        raise ValueError("Decoded frame count differs from the container index. Check for damaged frames.")
    splits = crossings(hips, course)
    finish = splits.get(str(course.distance), len(hips)-1)
    steps = sorted([step for f in feet for step in contact_steps(
        feet[f], course.fps, course.start, finish, f)], key=lambda s: s["contact"])
    warnings = ["Review every proposal on the original clip. Split timing uses the hip midpoint crossing the marker x.",
                "Review foot labels, missed early/late steps, ground level, and first fully airborne frames."]
    if len(splits) < course.distance // 10:
        warnings.append("One or more split crossings lack a continuous confident track.")
    if rejected_people:
        warnings.append(f"Skipped {rejected_people} frames containing multiple detected people.")
    if not steps:
        warnings.append("No complete contact intervals met the visibility and ground-clearance checks.")
    valid = {f: sum(s is not None for s in trace[course.start:finish+1]) for f, trace in feet.items()}
    result = {"schema":"sprint-pose-review/v1",
              "video":{"name":args.video.name,"frames":len(hips),"width":width,"height":height},
              "run":{"fps":course.fps,"playbackFps":playback,"distance":course.distance,"start":course.start,
                     "splits":splits,"steps":steps},
              "quality":{"reviewWindowFrames":finish-course.start+1,"usableFootFrames":valid,
                         "usableHipFrames":sum(x is not None for x in hips[course.start:finish+1])},
              "warnings":warnings,"markerCandidates":markers}
    if args.overlay:
        result['overlay'] = {k:v for k,v in overlay.items() if int(k) <= finish}
    save_new(args.output, result)
    print(f"Wrote {args.output} with {len(steps)} step and {len(splits)} split candidates.")
    for warning in warnings:
        print(f"• {warning}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("video", type=Path)
    parser.add_argument("calibration", type=Path)
    parser.add_argument("--model", type=Path, required=True)
    parser.add_argument("--output", type=Path, default=Path("review.json"))
    parser.add_argument("--suggest-markers", action="store_true", help="Include unassigned orange cone candidates.")
    parser.add_argument("--overlay", action="store_true", help="Include visible body landmarks for in-session replay.")
    args = parser.parse_args()
    try:
        analyze(args)
    except ImportError as e:
        sys.exit(f"Install the packages in requirements.txt first. {e}")
    except (OSError, ValueError, RuntimeError) as e:
        sys.exit(str(e))


if __name__ == "__main__":
    main()

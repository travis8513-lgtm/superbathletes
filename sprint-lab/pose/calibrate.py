"""Click course markers on the original local clip to generate calibration JSON."""
import argparse
import math
from pathlib import Path
import sys

from analyze import open_video, orange_candidates, save_new
from signals import Course


def calibrate(args):
    import cv2
    if not math.isfinite(args.fps) or not 1 <= args.fps <= 1000 or args.start < 0:
        raise ValueError("Use a positive physical FPS (up to 1000) and a nonnegative start frame.")
    frame = args.frame if args.frame is not None else args.start
    if frame < 0:
        raise ValueError("Calibration frame must be nonnegative.")
    with open_video(cv2, args.video) as cap:
        # Decode in presentation order so the selected frame has the same index as analysis.
        for _ in range(frame+1):
            ok, image = cap.read()
            if not ok:
                raise ValueError("Selected calibration frame is outside this clip.")
    height, width = image.shape[:2]
    if min(height, width) < 2:
        raise ValueError("Video frame is too small.")
    scale = min(1.0, 1200 / width, 680 / height)
    w, h = max(2, round(width*scale)), max(2, round(height*scale))
    thumb = cv2.resize(image, (w, h), interpolation=cv2.INTER_AREA)
    candidates = orange_candidates(cv2, image, frame) if args.suggest_markers else []
    marks = []
    title = "Course marker calibration"
    header = 44
    required = args.distance // 10 + 1

    def click(event, x, y, flags, params):
        if event == cv2.EVENT_LBUTTONDOWN and header <= y < h + header and len(marks) < required:
            marks.append({"yd":len(marks)*10, "x":x/(w-1), "y":(y-header)/(h-1)})

    cv2.namedWindow(title, cv2.WINDOW_AUTOSIZE)
    cv2.setMouseCallback(title, click)
    try:
        while True:
            canvas = cv2.copyMakeBorder(thumb, header, 0, 0, 0, cv2.BORDER_CONSTANT, value=(18,18,18))
            for c in candidates:
                xy = (round(c["x"]*(w-1)), header+round(c["y"]*(h-1)))
                cv2.circle(canvas, xy, 5, (0,200,255), 1)
            for c in marks:
                xy = (round(c["x"]*(w-1)), header+round(c["y"]*(h-1)))
                cv2.circle(canvas, xy, 4, (0,255,0), -1)
                cv2.putText(canvas, str(c["yd"]), xy, cv2.FONT_HERSHEY_SIMPLEX, .5, (0,255,0), 2)
            prompt = (f"Click ground point at {len(marks)*10} yd" if len(marks)<required
                      else "Enter to save")
            cv2.putText(canvas, f"{prompt}  |  U undo  |  Esc cancel", (8,28),
                        cv2.FONT_HERSHEY_SIMPLEX, .55, (255,255,255), 1)
            cv2.imshow(title, canvas)
            key = cv2.waitKey(30) & 255
            if key == 27 or cv2.getWindowProperty(title, cv2.WND_PROP_VISIBLE) < 1:
                print("Cancelled.")
                return
            if key in (ord("u"), ord("U")) and marks:
                marks.pop()
            if key in (10,13) and len(marks) == required:
                config = {"fps":args.fps, "distance":args.distance, "start":args.start,
                          "markers":marks, "frame":frame,
                          "video":{"name":args.video.name,"width":width,"height":height}}
                try:
                    Course(config)
                except ValueError as e:
                    print(f"{e} Press U to adjust marks.")
                    continue
                save_new(args.output, config)
                print(f"Wrote {args.output}")
                return
    finally:
        cv2.destroyAllWindows()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("video", type=Path)
    parser.add_argument("--fps", type=float, required=True, help="Physical capture FPS.")
    parser.add_argument("--distance", type=int, choices=[10,20,30,40], required=True)
    parser.add_argument("--start", type=int, required=True, help="Confirmed zero-based start frame.")
    parser.add_argument("--frame", type=int, help="Frame with clear markers; defaults to start.")
    parser.add_argument("--output", type=Path, default=Path("calibration.json"))
    parser.add_argument("--suggest-markers", action="store_true", help="Show possible orange cone bases.")
    args = parser.parse_args()
    try:
        calibrate(args)
    except (ImportError, OSError, ValueError, RuntimeError) as e:
        sys.exit(str(e))


if __name__ == "__main__":
    main()

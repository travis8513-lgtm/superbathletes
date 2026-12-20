"""Frame-domain signal logic. Image coordinates increase rightward and downward."""
from dataclasses import dataclass
from math import ceil, isfinite


def number(value):
    return type(value) in (int, float) and isfinite(value)


@dataclass(frozen=True)
class Point:
    x: float
    y: float


class Course:
    def __init__(self, data):
        if not isinstance(data, dict):
            raise ValueError("Calibration must be a JSON object.")
        self.distance = data.get("distance")
        self.fps = data.get("fps")
        self.start = data.get("start")
        if type(self.distance) is not int or self.distance not in (10, 20, 30, 40):
            raise ValueError("Distance must be 10, 20, 30 or 40 yards.")
        if not number(self.fps) or not 1 <= self.fps <= 1000:
            raise ValueError("Enter the physical capture rate in frames per second (1–1000).")
        if type(self.start) is not int or self.start < 0:
            raise ValueError("Start must be a nonnegative, zero-based frame number.")
        self.markers = data.get("markers")
        expected = list(range(0, self.distance + 1, 10))
        if not isinstance(self.markers, list) or len(self.markers) != len(expected):
            raise ValueError("Confirm the ground point at each ten-yard mark, including 0.")
        for mark, yd in zip(self.markers, expected):
            if (not isinstance(mark, dict) or type(mark.get("yd")) is not int
                    or mark["yd"] != yd or not all(number(mark.get(k)) and 0 <= mark[k] <= 1
                                                   for k in ("x", "y"))):
                raise ValueError("Markers need ordered yard values and normalized x/y coordinates.")
        self.direction = 1 if self.markers[-1]["x"] > self.markers[0]["x"] else -1
        for a, b in zip(self.markers, self.markers[1:]):
            if self.direction * (b["x"] - a["x"]) < .02:
                raise ValueError("Markers must advance across the image, with distinct x positions.")

    def locate(self, x):
        for a, b in zip(self.markers, self.markers[1:]):
            t = (x - a["x"]) / (b["x"] - a["x"])
            if 0 <= t <= 1:
                return a["yd"] + 10 * t, a["y"] + t * (b["y"] - a["y"])
        return None


@dataclass(frozen=True)
class Foot:
    x: float
    clearance: float
    yd: float


def foot_sample(course, ankle, heel, toe, leg_height):
    """Sole clearance relative to projected hip-to-ground height."""
    if any(p is None for p in (ankle, heel, toe)) or leg_height <= 0:
        return None
    observations = []
    for p in (heel, toe):
        projection = course.locate(p.x)
        if projection is None:
            return None
        yd, ground = projection
        observations.append(Foot(p.x, (ground - p.y) / leg_height, yd))
    sole = min(observations, key=lambda s: s.clearance)
    if ankle.y > max(heel.y, toe.y) + .12 * leg_height or sole.clearance < -.13:
        return None
    return sole


def contact_steps(samples, fps, start, finish, foot):
    """Require an airborne lead-in, a sustained stance, and a sustained release."""
    dwell = max(2, ceil(.012 * fps))
    minimum = max(dwell, ceil(.035 * fps))
    maximum = int(.40 * fps)
    result = []
    armed = False
    airborne = 0
    near = 0
    contact = None
    for i in range(start, finish + 1):
        s = samples[i]
        if s is None:
            armed, airborne, near, contact = False, 0, 0, None
            continue
        if s.clearance >= .11:
            airborne += 1
            near = 0
            if airborne == dwell:
                off = i - dwell + 1
                if contact is not None and minimum <= off - contact <= maximum:
                    stance_positions = [sample.yd for sample in samples[contact:off]]
                    # A foot sliding through the image can stay low during swing.
                    if max(stance_positions) - min(stance_positions) <= .75:
                        result.append({"foot": foot, "contact": contact, "off": off,
                                       "yd": round(samples[contact].yd, 3)})
                armed, contact = True, None
        else:
            airborne = 0
            if s.clearance <= .055:
                near += 1
                if armed and near == dwell:
                    contact, armed = i - dwell + 1, False
            else:
                near = 0
        if contact is not None and i - contact > maximum + dwell:
            armed, contact = False, None
    return result


def crossings(xs, course):
    """First forward hip crossing, confirmed by another frame beyond the marker."""
    result = {}
    previous_frame = course.start
    for marker in course.markers[1:]:
        target = marker["x"]
        for i in range(previous_frame + 1, len(xs) - 1):
            before, current, after = xs[i-1:i+2]
            if None in (before, current, after):
                continue
            sign = course.direction
            if sign*(before-target) < 0 <= sign*(current-target) and sign*(after-target) >= 0:
                result[str(marker["yd"])] = i
                previous_frame = i
                break
    return result


def check_time(frame, timestamp_ms, first_ms, previous_ms, playback_fps):
    if not isfinite(timestamp_ms) or (frame and timestamp_ms <= previous_ms):
        raise ValueError("The decoder did not provide increasing frame times. Use a constant-rate copy.")
    elapsed = timestamp_ms - first_ms
    expected = frame * 1000 / playback_fps
    tolerance = max(1.1, .35 * 1000 / playback_fps)
    if abs(elapsed - expected) > tolerance:
        raise ValueError(f"Variable or discontinuous timing near frame {frame}. Use an unchanged-frame-count constant-rate clip.")

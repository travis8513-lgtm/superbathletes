import unittest
from signals import Course, Point, Foot, foot_sample, crossings, contact_steps, check_time


def config():
    return {"fps":100, "distance":20, "start":1,
            "markers":[{"yd":0,"x":.9,"y":.9},{"yd":10,"x":.6,"y":.87},{"yd":20,"x":.1,"y":.82}]}


class CourseTests(unittest.TestCase):
    def test_right_to_left_interpolation(self):
        course = Course(config())
        yd, y = course.locate(.35)
        self.assertAlmostEqual(yd, 15)
        self.assertAlmostEqual(y, .845)
        self.assertIsNone(course.locate(.05))

    def test_reject_scrambled_markers_and_nonfinite_fps(self):
        for key, value in (("fps", float("nan")),("start", False),("distance", 12)):
            with self.subTest(key=key), self.assertRaises(ValueError):
                Course(dict(config(), **{key:value}))
        data = config()
        data["markers"][1]["x"] = .95
        with self.assertRaises(ValueError):
            Course(data)

    def test_first_confirmed_crossing_and_no_gap_bridge(self):
        course = Course(config())
        self.assertEqual(crossings([.9,.8,.61,.59,.58,.11,None,.09,.08], course), {"10":3})
        self.assertEqual(crossings([.9,.8,.59,.65,.58,.56,.11,.1,.09], course), {"10":4,"20":7})

    def test_first_airborne_after_sustained_contact(self):
        heights = [.12]*3 + [.02]*8 + [.15]*3
        samples = [Foot(.4, h, 5) for h in heights]
        self.assertEqual(contact_steps(samples,100,0,len(samples)-1,"L"),
                         [{"foot":"L","contact":3,"off":11,"yd":5}])
        samples[7] = None
        self.assertEqual(contact_steps(samples,100,0,len(samples)-1,"L"), [])

    def test_low_foot_that_moves_through_stance_is_rejected(self):
        samples = [Foot(.4, h, i*.15) for i,h in enumerate([.15]*2 + [.02]*8 + [.15]*2)]
        self.assertEqual(contact_steps(samples,100,0,len(samples)-1,"L"), [])

    def test_clip_start_on_ground_and_incomplete_end(self):
        samples = [Foot(.4, h, 4) for h in [.02]*8 + [.15]*8 + [.02]*8]
        self.assertEqual(contact_steps(samples,100,0,len(samples)-1,"R"), [])

    def test_reject_hidden_and_below_surface(self):
        course = Course(config())
        self.assertIsNone(foot_sample(course, None, Point(.6,.86), Point(.6,.86), .2))
        self.assertIsNone(foot_sample(course, Point(.6,.85), Point(.6,.96), Point(.6,.96), .2))
        s = foot_sample(course, Point(.6,.85), Point(.61,.86), Point(.6,.869), .2)
        self.assertAlmostEqual(s.clearance, .005)

    def test_variable_timestamps_rejected(self):
        for i, ms in enumerate([0, 33, 67, 100]):
            check_time(i, ms, 0, ms-1, 30)
        with self.assertRaises(ValueError):
            check_time(4, 166, 0, 100, 30)
        with self.assertRaises(ValueError):
            check_time(4, 100, 0, 100, 30)


if __name__ == "__main__":
    unittest.main()

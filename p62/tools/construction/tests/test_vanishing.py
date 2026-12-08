import tempfile
import unittest
from pathlib import Path

import cv2
import numpy as np

from construction import vanishing as v
from construction import geometry as g


def synthetic_layer(path):
    im = np.full((1024, 1792), 255, np.uint8)
    vp = np.array([666.67, 400.0])
    for ang in np.radians(np.arange(200, 341, 14)):
        d = np.array([np.cos(ang), -np.sin(ang)])
        a, b = vp - d * 120, vp - d * 700
        cv2.line(im, tuple(np.int32(a)), tuple(np.int32(b)), 0, 3)
    for x in range(150, 1700, 160):
        cv2.line(im, (x, 80), (x, 900), 0, 3)
    cv2.imwrite(str(path), im)


class VanishingTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.path = Path(cls.tmp.name) / "layer.png"
        synthetic_layer(cls.path)
        cls.segs, cls.lengths = v.detect_segments(cls.path)
        cls.vps = v.ransac_vps(cls.segs, cls.lengths, n_vps=2, seed=0)

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    def test_segments_are_on_the_grid(self):
        self.assertGreater(len(self.segs), 10)
        self.assertLessEqual(self.segs[:, [0, 2]].max(), g.GRID_W)
        self.assertLessEqual(self.segs[:, [1, 3]].max(), g.GRID_H)

    def test_finds_the_finite_vanishing_point(self):
        pts = [v.vp_point(x["vp"]) for x in self.vps]
        finite = [p for p in pts if p is not None]
        self.assertEqual(len(finite), 1)
        self.assertLess(np.hypot(finite[0][0] - 500, finite[0][1] - 300), 4.0)

    def test_finds_the_vertical_direction(self):
        far = [x for x in self.vps if v.vp_point(x["vp"]) is None]
        self.assertEqual(len(far), 1)
        d = v.direction_at(far[0]["vp"], np.array([600.0, 400.0]))
        self.assertGreater(abs(d[1]), 0.999)

    def test_ransac_is_seeded(self):
        again = v.ransac_vps(self.segs, self.lengths, n_vps=2, seed=0)
        for a, b in zip(self.vps, again):
            np.testing.assert_array_equal(a["inliers"], b["inliers"])

    def test_fan_has_no_stubs(self):
        out = v.perspective_strokes(self.segs, self.lengths, self.vps, fan_min_reach=150.0)
        vp = np.array([500.0, 300.0])
        def through_vp(s):
            a, b = np.array(s.points[0]), np.array(s.points[-1])
            d = b - a
            return abs(d[0] * (vp - a)[1] - d[1] * (vp - a)[0]) / np.hypot(*d) < 2.0
        fan = [s for s in out if through_vp(s) and abs(s.points[0][1] - s.points[-1][1]) > 1]
        self.assertGreater(len(fan), 3)
        for s in fan:
            reach = max(np.hypot(*(np.array(p) - vp)) for p in s.points)
            self.assertGreaterEqual(reach, 150.0)

    def test_perspective_strokes(self):
        out = v.perspective_strokes(self.segs, self.lengths, self.vps)
        self.assertGreater(len(out), 8)
        for s in out:
            self.assertEqual(s.kind, "perspective")
            self.assertTrue(g.inside_box(s.points, g.stroke_inset(s.weight)))
        # a horizon: one level stroke through y = 300
        level = [s for s in out if abs(s.points[0][1] - 300) < 1 and abs(s.points[-1][1] - 300) < 1]
        self.assertEqual(len(level), 1)


if __name__ == "__main__":
    unittest.main()

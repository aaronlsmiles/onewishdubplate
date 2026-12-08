import json
import unittest
from pathlib import Path

import cv2
import numpy as np

from construction import ellipses as e
from construction import geometry as g


def ring_panel(cx, cy, a, b, angle):
    im = np.full((g.GRID_H, g.GRID_W, 3), 131, np.uint8)
    cv2.ellipse(im, (cx, cy), (a, b), angle, 0, 360, (10, 10, 10), 2, cv2.LINE_AA)
    return im


class EllipsesTest(unittest.TestCase):
    def test_fit_recovers_a_ring(self):
        ink = e.ink_mask(ring_panel(600, 400, 22, 16, 15))
        fit = e.fit_ellipse(ink, 603, 398, 20)
        self.assertTrue(fit["fitted"])
        self.assertLess(np.hypot(fit["cx"] - 600, fit["cy"] - 400), 1.0)
        self.assertAlmostEqual(max(fit["a"], fit["b"]), 22, delta=1.5)
        self.assertAlmostEqual(min(fit["a"], fit["b"]), 16, delta=1.5)

    def test_falls_back_to_the_marked_circle(self):
        ink = e.ink_mask(np.full((g.GRID_H, g.GRID_W, 3), 131, np.uint8))
        fit = e.fit_ellipse(ink, 300, 300, 12)
        self.assertFalse(fit["fitted"])
        self.assertEqual((fit["cx"], fit["cy"], fit["a"], fit["b"]), (300, 300, 12, 12))

    def test_strokes_loop_past_closure_and_carry_axes(self):
        fit = {"cx": 600.0, "cy": 400.0, "a": 20.0, "b": 14.0, "angle_deg": 10.0, "fitted": True}
        out = e.ellipse_strokes(fit)
        self.assertEqual(len(out), 3)
        loop = out[0]
        self.assertGreater(loop.length, 2 * np.pi * 14)
        self.assertNotEqual(loop.points[0], loop.points[-1])
        for s in out:
            self.assertEqual(s.kind, "ellipse")

    def test_centres_file_is_on_the_grid(self):
        doc = json.loads((Path(e.__file__).parent / "centres.json").read_text())
        self.assertEqual(doc["grid"], [1344, 768])
        for c in doc["centres"]:
            self.assertTrue(g.inside_box([(c["x"], c["y"])], c["r"] * 1.4))


if __name__ == "__main__":
    unittest.main()

import unittest
import numpy as np
from construction import geometry as g


class GeometryTest(unittest.TestCase):
    def test_crop_box_is_the_genesis_crop(self):
        self.assertEqual((g.CROP_X0, g.CROP_Y0), (32, 24))
        self.assertEqual(g.BOX, (32, 24, 1312, 744))

    def test_polyline_length(self):
        self.assertAlmostEqual(g.polyline_length([(0, 0), (3, 4), (3, 10)]), 11.0)
        self.assertEqual(g.polyline_length([(1, 1)]), 0.0)

    def test_clip_to_box_keeps_only_the_inside(self):
        pieces = g.clip_to_box([(0, 400), (1344, 400)], inset=2.0)
        self.assertEqual(len(pieces), 1)
        xs = [p[0] for p in pieces[0]]
        self.assertAlmostEqual(min(xs), 34.0)
        self.assertAlmostEqual(max(xs), 1310.0)

    def test_clip_to_box_drops_a_line_outside(self):
        self.assertEqual(g.clip_to_box([(0, 5), (1344, 5)], inset=1.0), [])

    def test_clip_splits_a_line_that_leaves_and_returns(self):
        pieces = g.clip_to_box([(100, 100), (100, 5), (200, 5), (200, 100)], inset=1.0)
        self.assertEqual(len(pieces), 2)

    def test_inside_box(self):
        self.assertTrue(g.inside_box([(40, 40), (1300, 700)], inset=2.0))
        self.assertFalse(g.inside_box([(33, 40)], inset=2.0))

    def test_rigid_preserves_shape(self):
        p = np.array([(10, 10), (50, 20), (80, 90), (15, 60)], float)
        q = g.rigid(p, 1.234, 300.0, -45.0)
        dp = np.linalg.norm(p[:, None] - p[None], axis=2)
        dq = np.linalg.norm(q[:, None] - q[None], axis=2)
        np.testing.assert_allclose(dp, dq, atol=1e-9)
        self.assertFalse(np.allclose(p, q))

    def test_stroke_inset(self):
        self.assertEqual(g.stroke_inset(1.5), 1.75)


if __name__ == "__main__":
    unittest.main()

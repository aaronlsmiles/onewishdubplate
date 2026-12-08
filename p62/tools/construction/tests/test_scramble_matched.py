import unittest
import numpy as np

from construction import geometry as g
from construction import render as r
from construction import scramble as sc
from construction import strokes as st


def ground_with_ink_bands():
    """Ground everywhere except horizontal ink bands every 40 px, so placements differ in how much shows."""
    ground = np.ones((g.GRID_H, g.GRID_W), bool)
    for y in range(40, g.GRID_H, 40):
        ground[y - 3:y + 3, :] = False
    return ground


def sample():
    return [st.make("perspective", 1.25, [(100, 120), (700, 120)]),   # rides an ink band: mostly hidden
            st.make("perspective", 1.25, [(300, 50), (300, 650)]),    # crosses bands: mostly visible
            st.make("contour", 1.0, [(400, 300), (500, 330), (620, 390)])]


class MatchedScrambleTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.ground = ground_with_ink_bands()
        cls.c = sample()
        cls.n = sc.scramble_matched(cls.c, 2062, cls.ground)

    def test_visible_share(self):
        self.assertLess(r.visible_share(self.c[0], self.ground), 0.2)
        self.assertGreater(r.visible_share(self.c[1], self.ground), 0.7)

    def test_each_stroke_shows_as_many_pixels_as_in_c(self):
        for a, b in zip(self.c, self.n):
            va, na = r.visible_px(a, self.ground)
            vb, _ = r.visible_px(b, self.ground)
            self.assertLessEqual(abs(vb - va), sc.MATCH_TOL * na)

    def test_still_the_same_marks_moved_rigidly(self):
        self.assertEqual(st.stats(self.c)["count"], st.stats(self.n)["count"])
        for a, b in zip(self.c, self.n):
            self.assertEqual((a.kind, a.weight), (b.kind, b.weight))
            p, q = np.array(a.points), np.array(b.points)
            np.testing.assert_allclose(np.linalg.norm(p[:, None] - p[None], axis=2),
                                       np.linalg.norm(q[:, None] - q[None], axis=2), atol=0.003)
            self.assertTrue(g.inside_box(b.points, g.stroke_inset(b.weight)))
            self.assertNotEqual(a.points, b.points)

    def test_seeded(self):
        self.assertEqual(self.n, sc.scramble_matched(self.c, 2062, self.ground))


if __name__ == "__main__":
    unittest.main()

import math
import unittest
import numpy as np

from construction import scramble as sc
from construction import strokes as st
from construction import geometry as g


def sample():
    return (st.clipped_strokes("perspective", 1.25, [(0, 391), (1344, 391)])          # the horizon: full width
            + st.clipped_strokes("perspective", 1.25, [(484, 391), (60, 740)])
            + [st.make("contour", 1.0, [(300, 600), (400, 610), (520, 640), (610, 700)]),
               st.make("ellipse", 1.25, [(1062 + 20 * math.cos(t), 492 + 16 * math.sin(t))
                                         for t in np.radians(np.linspace(0, 380, 101))])])


class ScrambleTest(unittest.TestCase):
    def setUp(self):
        self.c = sample()
        self.n = sc.scramble(self.c, seed=2062)

    def test_same_count_kinds_weights(self):
        self.assertEqual(len(self.c), len(self.n))
        self.assertEqual([s.kind for s in self.c], [s.kind for s in self.n])
        self.assertEqual([s.weight for s in self.c], [s.weight for s in self.n])

    def test_lengths_kept(self):
        for a, b in zip(self.c, self.n):
            tol = 0.0015 * (len(a.points) - 1) + 1e-9
            self.assertAlmostEqual(a.length, b.length, delta=tol)

    def test_rigid_no_reshaping(self):
        for a, b in zip(self.c, self.n):
            p, q = np.array(a.points), np.array(b.points)
            dp = np.linalg.norm(p[:, None] - p[None], axis=2)
            dq = np.linalg.norm(q[:, None] - q[None], axis=2)
            np.testing.assert_allclose(dp, dq, atol=0.003)

    def test_all_inside_the_box(self):
        for s in self.n:
            self.assertTrue(g.inside_box(s.points, g.stroke_inset(s.weight)))

    def test_seeded(self):
        self.assertEqual(self.n, sc.scramble(self.c, seed=2062))
        self.assertNotEqual(self.n, sc.scramble(self.c, seed=2063))

    def test_strokes_actually_move(self):
        moved = sum(1 for a, b in zip(self.c, self.n) if a.points != b.points)
        self.assertEqual(moved, len(self.c))


if __name__ == "__main__":
    unittest.main()

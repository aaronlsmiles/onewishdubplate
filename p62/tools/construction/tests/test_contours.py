import unittest
import numpy as np

from construction import contours as c
from construction import geometry as g


def ground_plane():
    """Nearer towards the bottom, like a floor: depth grows with y."""
    y = np.arange(g.GRID_H, dtype=float)[:, None]
    return np.repeat(y / g.GRID_H, g.GRID_W, axis=1)


class ContoursTest(unittest.TestCase):
    def test_ground_plane_gives_level_lines(self):
        out = c.cross_contours(ground_plane(), levels=6, far_quantile=0.1)
        self.assertGreaterEqual(len(out), 5)
        for s in out:
            ys = [p[1] for p in s.points]
            self.assertLess(max(ys) - min(ys), 2.0)
            self.assertEqual(s.kind, "contour")
            self.assertTrue(g.inside_box(s.points, g.stroke_inset(s.weight)))

    def test_no_contour_runs_along_a_depth_edge(self):
        d = ground_plane()
        d[:, 600:] += 5.0  # a wall: a sharp jump at x = 600
        out = c.cross_contours(d, levels=8, far_quantile=0.0, near_quantile=1.0)
        for s in out:
            xs = np.array([p[0] for p in s.points])
            ys = np.array([p[1] for p in s.points])
            vertical_run = (np.abs(xs - 600) < 6).sum()
            self.assertLess(vertical_run, 3, "a contour followed the silhouette")

    def test_short_pieces_are_dropped(self):
        out = c.cross_contours(ground_plane(), levels=4, min_len=2000.0)
        self.assertEqual(out, [])

    def test_runs(self):
        r = c._runs(np.array([True, True, False, True, False, False, True, True, True]))
        self.assertEqual([list(x) for x in r], [[0, 1], [3], [6, 7, 8]])


if __name__ == "__main__":
    unittest.main()

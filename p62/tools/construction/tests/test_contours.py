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

    def test_ground_lines_recede(self):
        """Equal steps in world distance: the gaps between ground lines shrink towards the horizon."""
        out = c.cross_contours(ground_plane(), levels=8, far_quantile=0.05)
        ys = sorted({round(s.points[0][1]) for s in out}, reverse=True)
        gaps = np.diff(ys) * -1
        self.assertGreaterEqual(len(gaps), 5)
        self.assertTrue(all(a > b for a, b in zip(gaps, gaps[1:])), gaps)

    def test_a_contour_along_the_ink_is_dropped(self):
        """A contour that mostly runs along an inked line retraces the drawing; it is not a guide."""
        free = c.cross_contours(ground_plane(), levels=6, far_quantile=0.1)
        y = round(free[0].points[0][1])
        ink = np.zeros((g.GRID_H, g.GRID_W), bool)
        ink[y - 1:y + 2, :] = True
        inked = c.cross_contours(ground_plane(), levels=6, far_quantile=0.1, ink=ink)
        self.assertEqual(len(inked), len(free) - 1)
        self.assertNotIn(y, [round(s.points[0][1]) for s in inked])

    def test_crossing_an_inked_line_is_kept(self):
        """Guides cross the drawing's lines; only riding along them is cut."""
        free = c.cross_contours(ground_plane(), levels=6, far_quantile=0.1)
        ink = np.zeros((g.GRID_H, g.GRID_W), bool)
        ink[:, 699:702] = True  # a vertical inked line every ground line crosses
        crossed = c.cross_contours(ground_plane(), levels=6, far_quantile=0.1, ink=ink)
        self.assertEqual(len(crossed), len(free))

    def test_only_the_ridden_stretch_is_cut(self):
        """A line that rides ink for half its length keeps its free half."""
        free = c.cross_contours(ground_plane(), levels=6, far_quantile=0.1)
        y = round(free[0].points[0][1])
        ink = np.zeros((g.GRID_H, g.GRID_W), bool)
        ink[y - 1:y + 2, 100:800] = True
        kept = [s for s in c.cross_contours(ground_plane(), levels=6, far_quantile=0.1, ink=ink)
                if abs(s.points[0][1] - y) < 2]
        self.assertEqual(len(kept), 1)
        xs = [p[0] for p in kept[0].points]
        self.assertGreater(min(xs), 795)
        self.assertGreater(max(xs), 1300)

    def test_contours_keep_clear_of_a_depth_edge(self):
        """The blur spreads a jump sideways; no contour may sit in that band beside the silhouette."""
        d = ground_plane()
        d[:, 600:] += 0.5
        out = c.cross_contours(d, levels=8, far_quantile=0.0, near_quantile=1.0)
        self.assertGreater(len(out), 0)
        for s in out:
            self.assertTrue(all(abs(p[0] - 600) > 8 for p in s.points))

    def test_runs(self):
        r = c._runs(np.array([True, True, False, True, False, False, True, True, True]))
        self.assertEqual([list(x) for x in r], [[0, 1], [3], [6, 7, 8]])


if __name__ == "__main__":
    unittest.main()

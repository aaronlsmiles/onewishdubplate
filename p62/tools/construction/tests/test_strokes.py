import json
import tempfile
import unittest
from pathlib import Path

from construction import strokes as st
from construction import geometry as g


class StrokesTest(unittest.TestCase):
    def test_make_rounds_to_three_places(self):
        s = st.make("perspective", 1.25, [(1.23456, 2.0), (3.0, 4.98765)])
        self.assertEqual(s.points, ((1.235, 2.0), (3.0, 4.988)))
        self.assertEqual(s.weight, 1.25)

    def test_kind_is_checked(self):
        with self.assertRaises(ValueError):
            st.make("rain", 1.0, [(0, 0), (1, 1)])

    def test_two_points_needed(self):
        with self.assertRaises(ValueError):
            st.make("contour", 1.0, [(0, 0)])

    def test_clipped_strokes_stay_inside(self):
        out = st.clipped_strokes("perspective", 1.25, [(0, 300), (1344, 310)])
        self.assertEqual(len(out), 1)
        self.assertTrue(g.inside_box(out[0].points, g.stroke_inset(1.25)))

    def test_round_trip(self):
        a = [st.make("ellipse", 1.0, [(100, 100), (110, 120), (130, 90)]),
             st.make("contour", 1.25, [(200, 200), (300, 210)])]
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / "s.json"
            st.save(p, a, {"seed": 1})
            b, meta = st.load(p)
            self.assertEqual(a, b)
            self.assertEqual(meta, {"seed": 1})
            json.loads(p.read_text())

    def test_stats(self):
        a = [st.make("ellipse", 1.0, [(0, 0), (3, 4)]), st.make("contour", 1.25, [(0, 0), (0, 10)])]
        s = st.stats(a)
        self.assertEqual(s["count"], 2)
        self.assertAlmostEqual(s["total_length"], 15.0)
        self.assertEqual(s["weights"], [1.0, 1.25])
        self.assertEqual(s["by_kind"], {"perspective": 0, "contour": 1, "ellipse": 1})


if __name__ == "__main__":
    unittest.main()

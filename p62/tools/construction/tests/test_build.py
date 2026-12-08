import tempfile
import unittest
from pathlib import Path

import numpy as np
from PIL import Image

from construction import build, render, scramble, strokes as st
from construction import geometry as g

READY = build.STROKES.exists() and (build.OUT / "c-1280x720.png").exists()


@unittest.skipUnless(READY, "run `python -m construction.build all` first")
class BuildTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.c, _ = st.load(build.STROKES)
        cls.n, cls.n_meta = st.load(build.n_strokes_path(build.N_SEED))
        cls.nm, _ = st.load(build.nm_strokes_path(build.N_SEED))
        cls.img = {k: np.asarray(Image.open(build.OUT / f"{k}.png").convert("RGB"))
                   for k in ("c-1344x768", "n-1344x768", "nm-1344x768",
                             "c-1280x720", "n-1280x720", "nm-1280x720", "l-1280x720")}
        cls.panel = np.asarray(Image.open(build.PANEL).convert("RGB"))

    def test_guides_are_drawn_at_the_heavier_weights(self):
        by_kind = {}
        for s in self.c:
            by_kind.setdefault(s.kind, set()).add(s.weight)
        self.assertEqual(by_kind["perspective"], {2.0})
        self.assertEqual(by_kind["contour"], {1.75})
        self.assertEqual(by_kind["ellipse"], {2.0, 1.75})

    def test_c_and_nm_have_equal_ink_on_paper(self):
        a, b = st.stats(self.c), st.stats(self.nm)
        self.assertEqual(a["count"], b["count"])
        self.assertEqual(a["weights"], b["weights"])
        self.assertAlmostEqual(a["total_length"], b["total_length"], delta=1e-5 * a["total_length"])

    def test_nm_shows_about_as_much_blue_as_c(self):
        c = render.is_blue(self.img["c-1280x720"]).sum()
        nm = render.is_blue(self.img["nm-1280x720"]).sum()
        self.assertLess(abs(nm - c) / c, 0.05)

    def test_c_and_n_have_equal_ink_on_paper(self):
        a, b = st.stats(self.c), st.stats(self.n)
        self.assertEqual(a["count"], b["count"])
        self.assertEqual(a["weights"], b["weights"])
        self.assertEqual(a["by_kind"], b["by_kind"])
        self.assertAlmostEqual(a["total_length"], b["total_length"], delta=1e-5 * a["total_length"])

    def test_every_stroke_inside_the_crop_box(self):
        for s in self.c + self.n + self.nm:
            self.assertTrue(g.inside_box(s.points, g.stroke_inset(s.weight)))

    def test_blue_whitened_c_and_n_equal_l(self):
        for arm in ("c", "n", "nm"):
            full = self.img[f"{arm}-1344x768"]
            keep = ~render.is_blue(full)
            np.testing.assert_array_equal(full[keep], self.panel[keep])
            crop = self.img[f"{arm}-1280x720"]
            keep = ~render.is_blue(crop)
            np.testing.assert_array_equal(crop[keep], self.img["l-1280x720"][keep])

    def test_cropped_frames_are_the_genesis_crop_of_the_full_ones(self):
        for arm in ("c", "n"):
            np.testing.assert_array_equal(render.genesis_crop(self.img[f"{arm}-1344x768"]),
                                          self.img[f"{arm}-1280x720"])

    def test_same_seed_reproduces_n_byte_for_byte(self):
        n2 = scramble.scramble(self.c, build.N_SEED)
        self.assertEqual(n2, self.n)
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / "n.png"
            render.save_png(render.genesis_crop(render.composite(self.panel, render.coverage(n2))), p)
            self.assertEqual(p.read_bytes(), (build.OUT / "n-1280x720.png").read_bytes())

    def test_n_meta_records_the_seed(self):
        self.assertEqual(self.n_meta["seed"], build.N_SEED)


if __name__ == "__main__":
    unittest.main()

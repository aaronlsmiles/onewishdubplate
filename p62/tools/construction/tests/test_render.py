import subprocess
import tempfile
import unittest
from pathlib import Path
import shutil

import numpy as np
from PIL import Image

from construction import render as r
from construction import strokes as st
from construction import geometry as g

PANEL = Path.home() / "projects/stilldrawn/dataset/panels/est-line-2.png"


class RenderTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.panel = np.asarray(Image.open(PANEL).convert("RGB"))
        cls.strokes = (st.clipped_strokes("perspective", 1.25, [(0, 391), (1344, 391)])
                       + st.clipped_strokes("perspective", 1.25, [(484, 391), (40, 760)])
                       + [st.make("contour", 1.0, [(300, 600), (520, 640), (610, 700)])])
        cls.alpha = r.coverage(cls.strokes)
        cls.out = r.composite(cls.panel, cls.alpha)

    def test_coverage_floor(self):
        nz = self.alpha[self.alpha > 0]
        self.assertGreater(len(nz), 1000)
        self.assertGreaterEqual(nz.min(), r.COVERAGE_FLOOR)

    def test_the_panel_has_no_blue(self):
        self.assertFalse(r.is_blue(self.panel).any())

    def test_every_changed_pixel_is_blue(self):
        changed = (self.out != self.panel).any(axis=2)
        self.assertGreater(changed.sum(), 1000)
        self.assertTrue(r.is_blue(self.out)[changed].all())

    def test_non_blue_pixels_equal_the_panel(self):
        keep = ~r.is_blue(self.out)
        np.testing.assert_array_equal(self.out[keep], self.panel[keep])

    def test_ink_is_never_touched(self):
        ink = self.panel.astype(float).mean(axis=2) < r.GROUND_MIN_LUM
        np.testing.assert_array_equal(self.out[ink], self.panel[ink])

    def test_nothing_outside_the_crop_box(self):
        changed = (self.out != self.panel).any(axis=2)
        x0, y0, x1, y1 = g.BOX
        inner = np.zeros_like(changed)
        inner[y0:y1, x0:x1] = True
        self.assertFalse((changed & ~inner).any())

    @unittest.skipUnless(shutil.which("ffmpeg"), "ffmpeg not installed")
    def test_crop_matches_the_engine_genesis_crop(self):
        with tempfile.TemporaryDirectory() as d:
            out = Path(d) / "crop.png"
            subprocess.run(["ffmpeg", "-loglevel", "error", "-i", str(PANEL), "-vf",
                            "crop=1280:720:(in_w-1280)/2:(in_h-720)/2", str(out)], check=True)
            ref = np.asarray(Image.open(out).convert("RGB"))
        np.testing.assert_array_equal(r.genesis_crop(self.panel), ref)

    def test_png_save_is_byte_stable(self):
        with tempfile.TemporaryDirectory() as d:
            a, b = Path(d) / "a.png", Path(d) / "b.png"
            r.save_png(self.out, a)
            r.save_png(r.composite(self.panel, r.coverage(self.strokes)), b)
            self.assertEqual(a.read_bytes(), b.read_bytes())


if __name__ == "__main__":
    unittest.main()

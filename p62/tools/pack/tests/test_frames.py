import tempfile
import unittest
from pathlib import Path

import numpy as np
from PIL import Image

from pack import frames
from pack.tests import helpers


class FramesTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.clip = helpers.make_clip(Path(cls.tmp.name) / "a.mp4", n=9, w=1280 // 8, h=720 // 8)
        cls.n, cls.fps = frames.probe(cls.clip)
        cls.dec = frames.frames_at(cls.clip, range(cls.n))

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    def test_probe(self):
        self.assertEqual((self.n, self.fps), (9, 24.0))

    def test_strip_indices_round_half_up(self):
        self.assertEqual(frames.strip_indices(9), [0, 2, 4, 6, 8])
        self.assertEqual(frames.strip_indices(50), [0, 12, 25, 37, 49])
        self.assertEqual(frames.strip_indices(121), [0, 30, 60, 90, 120])

    def test_price_indices(self):
        self.assertEqual(frames.price_indices(73, 24.0), [0, 24, 48, 72])
        self.assertEqual(frames.price_indices(9, 24.0), [0, 8, 8, 8])

    def test_strip_size_and_gaps(self):
        a = [self.dec[i] for i in frames.strip_indices(self.n)]
        s = np.asarray(frames.glance_strip(a))
        self.assertEqual(s.shape, (5 * 360 + 4 * 6, 640, 3))
        self.assertTrue((s[360:366] == 255).all())

    def test_price_grid_size(self):
        g = np.asarray(frames.price_grid([self.dec[0]] * 4))
        self.assertEqual(g.shape, (726, 1286, 3))
        self.assertTrue((g[:, 640:646] == 255).all())

    def test_row_images_hold_the_frame_pixels_unresampled(self):
        first, last = self.dec[0], self.dec[self.n - 1]
        h, w = first.shape[:2]
        for row in range(3):
            im = np.asarray(frames.row_image(first, last, row))
            rh = h // 3 if h % 3 == 0 else None
            self.assertEqual(im.shape, (20 + 2 * rh + 12, 28 + w + 8, 3))
            xs = [frames.cut(w, k) for k in range(4)]
            for strip_no, fr in enumerate((first, last)):
                y0 = 20 + strip_no * (rh + 12)
                for k in range(3):
                    x0 = 28 + xs[k] + 4 * k
                    got = im[y0:y0 + rh, x0:x0 + xs[k + 1] - xs[k]]
                    self.assertTrue(np.array_equal(got, fr[row * rh:(row + 1) * rh, xs[k]:xs[k + 1]]))
                    if k:  # the gap between cells is white
                        self.assertTrue((im[y0:y0 + rh, x0 - 4:x0] == 255).all())
            # the gap between start and end strips is white
            self.assertTrue((im[20 + rh:20 + rh + 12] == 255).all())

    def test_full_size_row_is_1316_by_512(self):
        a = np.zeros((720, 1280, 3), np.uint8)
        self.assertEqual(frames.row_image(a, a, 0).size, (1316, 512))

    def test_labels_stay_in_the_margins(self):
        a = np.zeros((72, 128, 3), np.uint8)
        im = np.asarray(frames.row_image(a, a, 1))
        picture = im[20:20 + 24, 28:28 + 128 + 8]
        # the cell gaps are white, the cells black: no label pixel inside the picture rows
        self.assertEqual(set(np.unique(picture[:, :frames.cut(128, 1)])), {0})
        self.assertTrue((im[:20] < 255).any() and (im[:, :28] < 255).any())


if __name__ == "__main__":
    unittest.main()

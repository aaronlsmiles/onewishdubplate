import shutil
import tempfile
import unittest
from pathlib import Path

import numpy as np
from scipy.ndimage import distance_transform_edt

from construction.render import NONPHOTO_BLUE, is_blue
from m5 import lossless, mask

GROUND = 131


def ground_frame(h=90, w=160):
    f = np.full((h, w, 3), GROUND, np.uint8)
    f[10:12, 5:150] = 20  # an ink line, never under blue
    f[60:63, 20:40] = 15
    return f


def with_blue(f):
    out = f.copy()
    out[30:32, 10:140] = NONPHOTO_BLUE
    out[40:70, 100:102] = NONPHOTO_BLUE
    return out


class MaskTest(unittest.TestCase):
    def test_no_blue_survives_masking(self):
        c = with_blue(ground_frame())
        for halo in (0, 1, 2, 3):
            self.assertFalse(is_blue(mask.mask_frame(c, halo)).any(), halo)

    def test_frame_without_blue_is_unchanged_byte_for_byte(self):
        f = ground_frame()
        self.assertEqual(mask.mask_frame(f, 2).tobytes(), f.tobytes())

    def test_masked_c_equals_l_outside_the_halo_band(self):
        halo = 2
        l = ground_frame()
        c = with_blue(l)
        m = mask.mask_frame(c, halo)
        near = distance_transform_edt(~is_blue(c)) <= halo + 1
        self.assertTrue(near.any())
        self.assertTrue((m[~near] == l[~near]).all())

    def test_fill_takes_the_nearest_unmasked_pixel(self):
        f = np.full((5, 9, 3), 50, np.uint8)
        f[:, 7:] = 200
        m = np.zeros((5, 9), bool)
        m[2, 3:6] = True
        out = mask.fill(f, m)
        self.assertTrue((out[2, 3:6] == 50).all())

    def test_fill_refuses_a_fully_masked_frame(self):
        with self.assertRaises(ValueError):
            mask.fill(ground_frame(), np.ones((90, 160), bool))

    def test_halo_widens_the_mask(self):
        c = with_blue(ground_frame())
        a, b = mask.blue_mask(c, 0), mask.blue_mask(c, 2)
        self.assertTrue((b | a).sum() == b.sum() and b.sum() > a.sum())

    def test_halo_constant_is_a_small_whole_number(self):
        self.assertIn(mask.HALO_PX, (0, 1, 2, 3))


class LosslessTest(unittest.TestCase):
    def test_round_trip_is_exact(self):
        rng = np.random.default_rng(3)
        frames = rng.integers(0, 256, (4, 36, 64, 3), dtype=np.uint8)
        d = Path(tempfile.mkdtemp())
        try:
            p = d / "a.mkv"
            lossless.write(frames, 24.0, p)
            back = lossless.read(p)
            self.assertEqual(back.shape, frames.shape)
            self.assertTrue((back == frames).all())
        finally:
            shutil.rmtree(d)

    def test_two_writes_are_byte_identical(self):
        frames = np.stack([ground_frame(36, 64)] * 3)
        d = Path(tempfile.mkdtemp())
        try:
            lossless.write(frames, 24.0, d / "a.mkv")
            lossless.write(frames, 24.0, d / "b.mkv")
            self.assertEqual((d / "a.mkv").read_bytes(), (d / "b.mkv").read_bytes())
        finally:
            shutil.rmtree(d)

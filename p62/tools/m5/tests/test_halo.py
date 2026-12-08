import unittest

import numpy as np

from construction.render import NONPHOTO_BLUE
from m5 import halo


class HaloTableTest(unittest.TestCase):
    def test_counts_blue_left_and_differing_pixels(self):
        l = np.full((30, 40, 3), 131, np.uint8)
        c = l.copy()
        c[10:12, 5:30] = NONPHOTO_BLUE
        rows = halo.table(l, {"C": c}, halos=(0, 2))
        self.assertEqual([r["halo_px"] for r in rows], [0, 2])
        for r in rows:
            self.assertEqual(r["C"]["blue_left"], 0)
        # Filling from the ground gives back L exactly, so nothing differs.
        self.assertEqual(rows[0]["C"]["differing"], 0)

    def test_pick_takes_smallest_halo_with_no_blue_near_the_minimum(self):
        rows = [
            {"halo_px": 0, "C": {"blue_left": 5, "differing": 100}, "N": {"blue_left": 0, "differing": 100}},
            {"halo_px": 1, "C": {"blue_left": 0, "differing": 120}, "N": {"blue_left": 0, "differing": 110}},
            {"halo_px": 2, "C": {"blue_left": 0, "differing": 90}, "N": {"blue_left": 0, "differing": 90}},
            {"halo_px": 3, "C": {"blue_left": 0, "differing": 95}, "N": {"blue_left": 0, "differing": 95}},
        ]
        self.assertEqual(halo.pick(rows), 1)
        rows[1]["C"]["differing"] = 200
        self.assertEqual(halo.pick(rows), 2)


if __name__ == "__main__":
    unittest.main()

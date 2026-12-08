import json
import shutil
import sys
import tempfile
import unittest
from pathlib import Path

import numpy as np

from construction.render import NONPHOTO_BLUE
from m5 import VERSION, lossless, mask, run

FAKE_INKSTAB = '''
import argparse, json, sys
import imageio.v3 as iio
p = argparse.ArgumentParser()
p.add_argument("clip"); p.add_argument("--panel"); p.add_argument("--out")
a = p.parse_args()
fr = iio.imread(a.clip, plugin="pyav")
json.dump({"seen_frames": int(len(fr)), "max_chroma": int((fr.max(2).astype(int) - fr.min(2)).max())}, open(a.out, "w"))
'''


class RunTest(unittest.TestCase):
    def setUp(self):
        self.d = Path(tempfile.mkdtemp())
        f = np.full((36, 64, 3), 131, np.uint8)
        frames = np.stack([f, f, f]).copy()
        frames[0, 10:12, 5:50] = NONPHOTO_BLUE
        frames[1, 10:12, 5:20] = NONPHOTO_BLUE
        lossless.write(frames, 24.0, self.d / "clip.mkv")
        (self.d / "panel.png").write_bytes(b"panel")
        (self.d / "ink.py").write_text(FAKE_INKSTAB)

    def tearDown(self):
        shutil.rmtree(self.d)

    def go(self, out="o.json", keep=None):
        args = ["run", "--clip", str(self.d / "clip.mkv"), "--panel", str(self.d / "panel.png"),
                "--inkstab", str(self.d / "ink.py"), "--out", str(self.d / out),
                "--python", sys.executable]
        if keep:
            args += ["--keep-masked", str(keep)]
        run.main(args)
        return json.loads((self.d / out).read_text())

    def test_output_records_inputs_and_blue_counts(self):
        r = self.go()
        self.assertEqual(r["version"], VERSION)
        self.assertEqual(r["halo_px"], mask.HALO_PX)
        self.assertEqual(r["blue_px_per_frame"][2], 0)
        self.assertGreater(r["blue_px_per_frame"][0], r["blue_px_per_frame"][1])
        self.assertEqual(r["blue_px"], {"first": r["blue_px_per_frame"][0], "last": 0, "min": 0})
        for k in ("clip_sha256", "panel_sha256", "inkstab_sha256"):
            self.assertEqual(len(r[k]), 64)

    def test_inkstab_sees_a_clip_with_no_blue(self):
        r = self.go()
        self.assertEqual(r["inkstab"]["seen_frames"], 3)
        self.assertEqual(r["inkstab"]["max_chroma"], 0)

    def test_kept_masked_clip_is_the_masked_frames(self):
        self.go(keep=self.d / "kept.mkv")
        kept = lossless.read(self.d / "kept.mkv")
        self.assertEqual(kept.shape[0], 3)
        self.assertTrue((kept == 131).all())

    def test_two_runs_give_identical_output(self):
        self.go("a.json")
        self.go("b.json")
        self.assertEqual((self.d / "a.json").read_bytes(), (self.d / "b.json").read_bytes())

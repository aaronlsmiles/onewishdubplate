import unittest
from construction import depth


class DepthGuardTest(unittest.TestCase):
    def test_small_only(self):
        self.assertEqual(depth.REPO, "depth-anything/Depth-Anything-V2-Small")
        self.assertEqual(depth.FILENAME, "depth_anything_v2_vits.pth")

    def test_licence_guard_refuses_non_commercial(self):
        with self.assertRaises(RuntimeError):
            depth.check_licence("cc-by-nc-4.0")
        depth.check_licence("apache-2.0")

    def test_guard_refuses_other_checkpoints(self):
        with self.assertRaises(RuntimeError):
            depth.check_checkpoint("depth-anything/Depth-Anything-V2-Large", "depth_anything_v2_vitl.pth")


if __name__ == "__main__":
    unittest.main()

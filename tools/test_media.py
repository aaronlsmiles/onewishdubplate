import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import media


class T(unittest.TestCase):
    def test_key(self):
        self.assertEqual(media.key_for("a.mp4"), "onewishdubplate/v1/clips/a.mp4")

    def test_parse_and_status(self):
        self.assertEqual(media.parse_name("n006-billed-final-1.mp4")["regen"], "1")
        self.assertEqual(media.parse_name("eval-2026.mp4")["kind"], "eval")
        w = {"nodes": [{"lanes": {"billed": {"final": {"path": "world/clips/n006-billed-final-1.mp4"}}}}]}
        cur = media.current_paths(w)
        self.assertEqual(media.status_for("n006-billed-final-1.mp4", cur), "current")
        self.assertEqual(media.status_for("n006-billed-final-0.mp4", cur), "superseded")


if __name__ == "__main__":
    unittest.main()

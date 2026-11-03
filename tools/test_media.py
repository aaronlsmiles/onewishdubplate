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

    def test_frame_key_and_checks(self):
        import tempfile
        self.assertEqual(media.frame_key("n010-billed-last.jpg"), "onewishdubplate/v1/frames/n010-billed-last.jpg")
        with tempfile.TemporaryDirectory() as d:
            good = Path(d) / "n010-billed-last.jpg"
            good.write_bytes(b"\xff\xd8\xff\xe0rest")
            self.assertEqual(media.frame_item(str(good)).size, 8)
            png = Path(d) / "n010-billed-last.png"
            png.write_bytes(b"\x89PNG")
            with self.assertRaises(SystemExit):
                media.frame_item(str(png))
            fake = Path(d) / "n011-billed-last.jpg"
            fake.write_bytes(b"\x89PNG")
            with self.assertRaises(SystemExit):
                media.frame_item(str(fake))


class FakeR2:
    """Records what would be deleted; never reaches R2."""

    def __init__(self):
        self.deleted = []

    def delete_object(self, Bucket, Key):
        self.deleted.append((Bucket, Key))


class RoomDelete(unittest.TestCase):
    ROOM = "onewishdubplate/room/v003-wished-" + "c" * 32 + ".mp4"
    STAGING = "onewishdubplate/room-staging/v001-billed-" + "d" * 32 + ".mp4"

    def test_deletes_room_keys_only(self):
        r2 = FakeR2()
        media.cmd_room_delete(media.room_keys([self.ROOM, self.STAGING, self.ROOM]), client=r2)
        self.assertEqual([k for _, k in r2.deleted], [self.ROOM, self.STAGING])
        self.assertTrue(all(b == "stilldrawn-media" for b, _ in r2.deleted))

    def test_refuses_any_other_prefix_and_the_whole_list_with_it(self):
        for bad in (
            "onewishdubplate/v1/clips/n006-billed-final-1.mp4",
            "onewishdubplate/v1/frames/n010-billed-last.jpg",
            "onewishdubplate/roomy/x.mp4",
            "onewishdubplate/room",
            "onewishdubplate/room/",
            "onewishdubplate/room/../v1/clips/n006-billed-final-1.mp4",
            "onewishdubplate/room/sub/x.mp4",
            "onewishdubplate/room/.hidden",
            "other/onewishdubplate/room/x.mp4",
            "/onewishdubplate/room/x.mp4",
        ):
            with self.assertRaises(SystemExit, msg=bad):
                media.room_keys([self.ROOM, bad])

    def test_needs_a_key(self):
        with self.assertRaises(SystemExit):
            media.room_keys([])


if __name__ == "__main__":
    unittest.main()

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
    """Records what would be deleted; never reaches R2. `objects` is the bucket's keys; listing pages them two at a time."""

    def __init__(self, objects=()):
        self.deleted = []
        self.objects = list(objects)
        self.lists = []

    def list_objects_v2(self, Bucket, Prefix, ContinuationToken=None):
        self.lists.append(Prefix)
        hits = sorted(k for k in self.objects if k.startswith(Prefix))
        start = int(ContinuationToken or 0)
        page = hits[start:start + 2]
        more = start + 2 < len(hits)
        return {"Contents": [{"Key": k} for k in page], "IsTruncated": more, **({"NextContinuationToken": str(start + 2)} if more else {})}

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

    def test_row_deletes_every_object_under_the_rows_prefix_in_its_stage_only(self):
        mine = [f"onewishdubplate/room-staging/v001-{lane}-{'a' * 31}{i}.mp4" for lane in ("wished", "billed") for i in range(2)] + ["onewishdubplate/room-staging/v001-wished-late.mp4"]
        others = [
            "onewishdubplate/room-staging/v0010-wished-" + "e" * 32 + ".mp4",  # another row whose id starts with this one's
            "onewishdubplate/room-staging/v002-wished-" + "f" * 32 + ".mp4",
            "onewishdubplate/room/v001-wished-" + "b" * 32 + ".mp4",  # production's, same id
            "onewishdubplate/v1/clips/n006-billed-final-1.mp4",
        ]
        r2 = FakeR2(mine + others)
        media.cmd_room_delete_row(media.row_prefix(["--row", "v001", "--stage", "staging"]), client=r2)
        self.assertEqual(sorted(k for _, k in r2.deleted), sorted(mine))  # paged through: five keys, two to a page
        self.assertEqual(set(r2.lists), {"onewishdubplate/room-staging/v001-"})
        prod = FakeR2(mine + others)
        media.cmd_room_delete_row(media.row_prefix(["--row", "v001", "--stage", "production"]), client=prod)
        self.assertEqual([k for _, k in prod.deleted], ["onewishdubplate/room/v001-wished-" + "b" * 32 + ".mp4"])

    def test_row_with_nothing_under_it_deletes_nothing(self):
        r2 = FakeR2(["onewishdubplate/room-staging/v002-wished-x.mp4"])
        media.cmd_room_delete_row(media.row_prefix(["--row", "v001", "--stage", "staging"]), client=r2)
        self.assertEqual(r2.deleted, [])

    def test_row_refuses_a_bad_id_stage_or_shape_before_any_call(self):
        for bad in (
            ["--row", "v001"],
            ["--row", "v001", "--stage", "dev"],
            ["--row", "v01", "--stage", "staging"],
            ["--row", "v001/../v1", "--stage", "staging"],
            ["--row", "", "--stage", "staging"],
            ["--row", "n010", "--stage", "staging"],
            ["--row", "v001", "--stage", "staging", "extra"],
            ["--stage", "staging", "--row", "v001"],
        ):
            with self.assertRaises(SystemExit, msg=str(bad)):
                media.row_prefix(bad)

    def test_row_stops_the_whole_run_if_a_listed_key_is_not_a_room_name(self):
        r2 = FakeR2(["onewishdubplate/room-staging/v001-wished-ok.mp4", "onewishdubplate/room-staging/v001-sub/deeper.mp4"])
        with self.assertRaises(SystemExit):
            media.cmd_room_delete_row(media.row_prefix(["--row", "v001", "--stage", "staging"]), client=r2)
        self.assertEqual(r2.deleted, [])


if __name__ == "__main__":
    unittest.main()

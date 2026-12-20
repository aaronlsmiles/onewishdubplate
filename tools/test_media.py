import contextlib
import hashlib
import io
import shutil
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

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


class FakeBucket:
    """Objects in a dict; never reaches R2. A missing key raises as botocore's ClientError does (an .response with the code)."""

    def __init__(self, objects=None):
        self.objects = dict(objects or {})
        self.puts = []

    def head_object(self, Bucket, Key):
        if Key not in self.objects:
            e = Exception("404")
            e.response = {"Error": {"Code": "404"}}
            raise e
        return self.objects[Key]

    def put_object(self, Bucket, Key, Body, ContentType, CacheControl, Metadata):
        data = Body.read()
        self.puts.append(Key)
        self.objects[Key] = {"ContentLength": len(data), "Metadata": Metadata, "ContentType": ContentType, "CacheControl": CacheControl, "Body": data}

    def fetch(self, url):
        """What the public host would serve for `url`: the stored bytes' hash and type, or a 404."""
        o = self.objects.get(url[len(media.PUBLIC):])
        if o is None:
            return 404, None, None, None
        return 200, o["ContentType"], hashlib.sha256(o["Body"]).hexdigest(), o["CacheControl"]


class Films(unittest.TestCase):
    def setUp(self):
        self.dir = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.dir, ignore_errors=True)
        for n, _ in media.FILMS:
            (self.dir / n).write_bytes(n.encode() * 40)

    def stored(self, item, **over):
        return {"ContentLength": item.size, "Metadata": {"sha256": item.sha256}, "ContentType": item.ctype, "CacheControl": media.CACHE,
                "Body": item.path.read_bytes(), **over}

    def run_films(self, bucket, its=None):
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            bad = media.cmd_films(its or media.film_items(self.dir), client=bucket, fetch=bucket.fetch)
        return bad, out.getvalue().splitlines()

    def test_keys_are_under_the_films_prefix_not_the_clips(self):
        its = media.film_items(self.dir)
        self.assertEqual(media.FILMS_PREFIX, "onewishdubplate/films/v1/")
        self.assertNotEqual(media.FILMS_PREFIX, media.PREFIX)
        self.assertEqual([i.key for i in its], ["onewishdubplate/films/v1/" + n for n in (
            "film-16x9.mp4", "film-9x16.mp4", "poster.jpg", "loop.mp4", "loop-poster.jpg", "film.srt", "film.vtt")])
        self.assertEqual(media.film_key("poster.jpg"), "onewishdubplate/films/v1/poster.jpg")
        self.assertTrue(all(i.size == len(i.path.read_bytes()) and i.sha256 == hashlib.sha256(i.path.read_bytes()).hexdigest() for i in its))

    def test_content_types(self):
        types = {i.path.name: i.ctype for i in media.film_items(self.dir)}
        self.assertEqual(types, {"film-16x9.mp4": "video/mp4", "film-9x16.mp4": "video/mp4", "loop.mp4": "video/mp4",
                                 "poster.jpg": "image/jpeg", "loop-poster.jpg": "image/jpeg",
                                 "film.srt": "application/x-subrip; charset=utf-8", "film.vtt": "text/vtt; charset=utf-8"})

    def test_a_missing_or_empty_file_stops_the_plan_and_names_it(self):
        (self.dir / "loop.mp4").unlink()
        (self.dir / "film.srt").write_bytes(b"")
        with self.assertRaises(SystemExit) as cm:
            media.film_items(self.dir)
        self.assertIn("loop.mp4", str(cm.exception))
        self.assertIn("film.srt", str(cm.exception))
        self.assertNotIn("poster.jpg", str(cm.exception))
        with self.assertRaises(SystemExit):
            media.film_items(self.dir / "nowhere")

    def test_plan_lists_every_file_with_key_hash_and_type(self):
        its = media.film_items(self.dir)
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            media.cmd_films_plan(its)
        lines = out.getvalue().splitlines()
        self.assertEqual(len(lines), 8)
        for i, line in zip(its, lines):
            for part in (str(i.size), i.sha256, i.key, i.ctype):
                self.assertIn(part, line)

    def test_uploads_what_is_missing_with_type_cache_and_hash_then_checks_the_public_copy(self):
        b = FakeBucket()
        bad, lines = self.run_films(b)
        self.assertEqual(bad, 0)
        self.assertEqual(len(lines), 7)
        self.assertTrue(all(l.startswith("PASS uploaded ") for l in lines))
        self.assertEqual(sorted(b.puts), sorted(i.key for i in media.film_items(self.dir)))
        for i in media.film_items(self.dir):
            o = b.objects[i.key]
            self.assertEqual((o["ContentType"], o["CacheControl"], o["Metadata"]), (i.ctype, media.CACHE, {"sha256": i.sha256}))

    def test_same_bytes_already_there_are_skipped_and_still_checked(self):
        its = media.film_items(self.dir)
        b = FakeBucket({its[0].key: self.stored(its[0]), its[5].key: self.stored(its[5])})
        bad, lines = self.run_films(b)
        self.assertEqual(bad, 0)
        self.assertEqual(sorted(b.puts), sorted(i.key for i in its[1:5] + its[6:]))
        self.assertEqual([l.split()[1] for l in lines], ["skipped", "uploaded", "uploaded", "uploaded", "uploaded", "skipped", "uploaded"])
        self.assertEqual(self.run_films(b)[1][0].split()[:2], ["PASS", "skipped"])  # a second run sends nothing
        self.assertEqual(len(b.puts), 5)

    def test_a_key_that_exists_with_other_bytes_stops_the_run_before_anything_is_sent(self):
        its = media.film_items(self.dir)
        for bad_object in (self.stored(its[5], ContentLength=its[5].size + 1),
                           self.stored(its[5], Metadata={"sha256": "0" * 64}),
                           self.stored(its[5], Metadata={})):
            b = FakeBucket({its[5].key: bad_object})  # the last key differs; the five before it are missing
            with self.assertRaises(SystemExit) as cm:
                self.run_films(b)
            self.assertIn(its[5].key, str(cm.exception))
            self.assertEqual(b.puts, [])

    def test_a_failed_public_check_is_reported_per_file_and_counted(self):
        its = media.film_items(self.dir)
        b = FakeBucket()
        served = b.fetch

        def fetch(url):
            status, ctype, digest, cache = served(url)
            if url.endswith("/poster.jpg"):
                return 404, None, None, None
            if url.endswith("/film.srt"):
                return status, "text/plain", digest, cache
            if url.endswith("/loop.mp4"):
                return status, ctype, "f" * 64, cache
            return status, ctype, digest, cache

        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            bad = media.cmd_films(its, client=b, fetch=fetch)
        lines = out.getvalue().splitlines()
        self.assertEqual(bad, 3)
        self.assertEqual([l.split()[0] for l in lines], ["PASS", "PASS", "FAIL", "FAIL", "PASS", "FAIL", "PASS"])
        self.assertIn("status=404", lines[2])
        self.assertIn("sha256=DIFFERS", lines[3])
        self.assertIn("text/plain", lines[5])

    def test_content_type_check_ignores_case_and_spacing_but_not_the_type(self):
        its = media.film_items(self.dir)
        b = FakeBucket()

        def fetch(url):
            status, ctype, digest, cache = b.fetch(url)
            return status, "Application/X-Subrip;Charset=UTF-8" if url.endswith(".srt") else ctype, digest, cache
        with contextlib.redirect_stdout(io.StringIO()):
            self.assertEqual(media.cmd_films(its, client=b, fetch=fetch), 0)

    def md(self):
        return ("# Media and credits\n\n## Objects on the media host\n\n| Path | Bytes | sha256 |\n|---|---|---|\n| `a` | 1 | `b` |\n\n"
                "The room's start frame.\n\n" + media.BEGIN + "\n## R2 mirror\n\n| key |\n|---|\n| `k` |\n" + media.END + "\n")

    def test_manifest_block_is_a_table_of_path_bytes_sha256_type(self):
        its = media.film_items(self.dir)
        block = media.films_block(its)
        self.assertTrue(block.startswith(media.FILMS_BEGIN + "\n## Films on the media host\n\n| Path | Bytes | sha256 | type |\n|---|---|---|---|\n"))
        self.assertTrue(block.endswith(media.FILMS_END + "\n"))
        self.assertEqual(block.count("\n| `onewishdubplate/films/v1/"), 7)
        for i in its:
            self.assertIn(f"| `{i.key}` | {i.size} | `{i.sha256}` | `{i.ctype}` |", block)

    def test_manifest_goes_after_objects_section_and_is_idempotent(self):
        block = media.films_block(media.film_items(self.dir))
        once = media.with_films(self.md(), block)
        self.assertEqual(media.with_films(once, block), once)
        self.assertEqual(once.count(media.FILMS_BEGIN), 1)
        self.assertLess(once.index("## Objects on the media host"), once.index(media.FILMS_BEGIN))
        self.assertLess(once.index(media.FILMS_END), once.index(media.BEGIN))
        self.assertEqual(once.replace(block + "\n", "", 1), self.md())  # nothing else moved or changed

    def test_manifest_rewrites_its_own_block_in_place_when_a_file_changes(self):
        once = media.with_films(self.md(), media.films_block(media.film_items(self.dir)))
        (self.dir / "poster.jpg").write_bytes(b"a new poster")
        new_block = media.films_block(media.film_items(self.dir))
        twice = media.with_films(once, new_block)
        self.assertNotEqual(twice, once)
        self.assertEqual(twice.count(media.FILMS_BEGIN), 1)
        self.assertEqual(twice.count("## Films on the media host"), 1)
        self.assertIn(f"| {len(b'a new poster')} |", twice)
        self.assertEqual(twice.split(media.FILMS_BEGIN)[0], once.split(media.FILMS_BEGIN)[0])
        self.assertEqual(twice.split(media.FILMS_END)[1], once.split(media.FILMS_END)[1])

    def test_manifest_without_an_r2_block_appends_and_without_a_file_starts_one(self):
        block = media.films_block(media.film_items(self.dir))
        self.assertTrue(media.with_films("# Media\n\ntext\n", block).endswith("text\n\n" + block))
        its = media.film_items(self.dir)
        with mock.patch.object(media, "ROOT", self.dir):
            with contextlib.redirect_stdout(io.StringIO()):
                media.cmd_films_manifest(its)
                first = (self.dir / "MEDIA.md").read_text()
                media.cmd_films_manifest(its)
            self.assertEqual((self.dir / "MEDIA.md").read_text(), first)
        self.assertTrue(first.startswith("# Media and credits\n"))

    def test_dry_manifest_prints_the_block_and_writes_nothing(self):
        its = media.film_items(self.dir)
        (self.dir / "MEDIA.md").write_text(self.md())
        out = io.StringIO()
        with mock.patch.object(media, "ROOT", self.dir), contextlib.redirect_stdout(out):
            media.cmd_films_manifest(its, dry=True)
        self.assertIn("## Films on the media host", out.getvalue())
        self.assertEqual((self.dir / "MEDIA.md").read_text(), self.md())


class P62Clips(unittest.TestCase):
    def setUp(self):
        self.dir = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.dir, ignore_errors=True)
        for a, n in media.p62_names():
            (self.dir / a).mkdir(exist_ok=True)
            (self.dir / a / n).write_bytes(f"{a}/{n}".encode() * 20)

    def run_p62(self, bucket, its=None):
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            bad = media.cmd_films(its or media.p62_items(self.dir), client=bucket, fetch=bucket.fetch, prefix=media.P62_PREFIX)
        return bad, out.getvalue().splitlines()

    def test_a_hundred_clips_keyed_arm_then_name_under_the_p62_prefix(self):
        its = media.p62_items(self.dir)
        self.assertEqual(len(its), 100)
        self.assertEqual(len({i.key for i in its}), 100)
        self.assertEqual(its[0].key, "onewishdubplate/p62/clips/L/s01-seed6201.mp4")
        self.assertEqual(its[1].key, "onewishdubplate/p62/clips/L/s01-seed6301.mp4")
        self.assertEqual(its[-1].key, "onewishdubplate/p62/clips/N/s10-seed6310.mp4")
        self.assertTrue(all(i.ctype == "video/mp4" for i in its))
        self.assertEqual(media.P62_PREFIX, "onewishdubplate/p62/clips/")

    def test_a_missing_empty_or_stray_file_stops_the_plan_and_names_it(self):
        (self.dir / "Hd" / "s03-seed6203.mp4").unlink()
        (self.dir / "C" / "s04-seed6304.mp4").write_bytes(b"")
        (self.dir / "C" / "notes.txt").write_text("x")
        with self.assertRaises(SystemExit) as e:
            media.p62_items(self.dir)
        msg = str(e.exception)
        for name in ("Hd/s03-seed6203.mp4", "C/s04-seed6304.mp4", "C/notes.txt"):
            self.assertIn(name, msg)

    def test_plan_prints_every_clip_and_the_total_and_sends_nothing(self):
        its = media.p62_items(self.dir)
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            media.cmd_p62_plan(its)
        lines = out.getvalue().splitlines()
        self.assertEqual(len(lines), 101)
        self.assertIn(f"100 files, {sum(i.size for i in its)} bytes", lines[-1])
        self.assertIn("nothing sent", lines[-1])

    def test_uploads_with_type_cache_and_hash_then_checks_the_public_copy(self):
        b = FakeBucket()
        bad, lines = self.run_p62(b)
        self.assertEqual(bad, 0)
        self.assertEqual(len(b.puts), 100)
        o = b.objects["onewishdubplate/p62/clips/Hd/s03-seed6203.mp4"]
        self.assertEqual((o["ContentType"], o["CacheControl"]), ("video/mp4", media.CACHE))
        self.assertEqual(o["Metadata"], {"sha256": hashlib.sha256(o["Body"]).hexdigest()})
        self.assertTrue(all(l.startswith("PASS uploaded") for l in lines))

    def test_a_second_run_sends_nothing_and_a_changed_clip_stops_the_run_before_anything_is_sent(self):
        b = FakeBucket()
        self.run_p62(b)
        b.puts.clear()
        self.assertEqual(self.run_p62(b)[0], 0)
        self.assertEqual(b.puts, [])
        (self.dir / "N" / "s10-seed6310.mp4").write_bytes(b"re-encoded")
        with self.assertRaises(SystemExit):
            self.run_p62(b)
        self.assertEqual(b.puts, [])

    def test_a_key_outside_the_prefix_is_refused(self):
        film = media.FilmItem(self.dir / "L" / "s01-seed6201.mp4", 1, "a" * 64, "video/mp4")
        with self.assertRaises(AssertionError):
            self.run_p62(FakeBucket(), [film])

    def test_manifest_block_is_idempotent_and_sits_ahead_of_the_r2_block(self):
        block = media.p62_block(media.p62_items(self.dir))
        self.assertTrue(block.startswith(media.P62_BEGIN + "\n## Line art test clips on the media host\n"))
        self.assertTrue(block.endswith(media.P62_END + "\n"))
        self.assertEqual(block.count("\n| `onewishdubplate/p62/clips/"), 100)
        md = "# Media\n\n## Objects on the media host\n\ntext\n\n" + media.BEGIN + "\n## R2 mirror\n" + media.END + "\n"
        once = media.with_block(md, block, media.P62_BEGIN, media.P62_END)
        self.assertEqual(media.with_block(once, block, media.P62_BEGIN, media.P62_END), once)
        self.assertLess(once.index(media.P62_END), once.index(media.BEGIN))
        self.assertEqual(once.replace(block + "\n", "", 1), md)

    def test_films_and_p62_blocks_do_not_disturb_each_other(self):
        md = "# Media\n\n" + media.BEGIN + "\n## R2 mirror\n" + media.END + "\n"
        films = media.films_block([media.FilmItem(self.dir / "L" / "s01-seed6201.mp4", 1, "a" * 64, "video/mp4")])
        p62 = media.p62_block(media.p62_items(self.dir))
        both = media.with_block(media.with_films(md, films), p62, media.P62_BEGIN, media.P62_END)
        self.assertEqual(media.with_films(both, films), both)
        self.assertEqual(media.with_block(both, p62, media.P62_BEGIN, media.P62_END), both)

    def test_manifest_command_writes_and_dry_run_does_not(self):
        its = media.p62_items(self.dir)
        with mock.patch.object(media, "ROOT", self.dir):
            with contextlib.redirect_stdout(io.StringIO()):
                media.cmd_p62_manifest(its, dry=True)
            self.assertFalse((self.dir / "MEDIA.md").exists())
            with contextlib.redirect_stdout(io.StringIO()):
                media.cmd_p62_manifest(its)
                first = (self.dir / "MEDIA.md").read_text()
                media.cmd_p62_manifest(its)
            self.assertEqual((self.dir / "MEDIA.md").read_text(), first)
        self.assertEqual(first.count(media.P62_BEGIN), 1)


class P62Film(unittest.TestCase):
    def setUp(self):
        self.dir = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.dir, ignore_errors=True)
        for n, _ in media.FILMS:
            (self.dir / n).write_bytes(b"p62 " + n.encode() * 40)

    def run_film(self, bucket, its=None):
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            bad = media.cmd_films(its or media.p62_film_items(self.dir), client=bucket, fetch=bucket.fetch, prefix=media.P62_FILM_PREFIX)
        return bad, out.getvalue().splitlines()

    def test_the_seven_files_keyed_under_the_p62_films_prefix_from_p62_film_out(self):
        its = media.p62_film_items(self.dir)
        self.assertEqual(media.P62_FILM_PREFIX, "onewishdubplate/p62/films/v1/")
        self.assertEqual(media.P62_FILM_OUT, media.ROOT / "p62" / "film" / "out")
        self.assertEqual([i.key for i in its], ["onewishdubplate/p62/films/v1/" + n for n, _ in media.FILMS])
        self.assertEqual({i.path.name: i.ctype for i in its}, dict(media.FILMS))
        self.assertTrue(all(i.sha256 == hashlib.sha256(i.path.read_bytes()).hexdigest() for i in its))

    def test_never_lands_on_p02s_own_films_or_the_clips(self):
        keys = [i.key for i in media.p62_film_items(self.dir)]
        self.assertFalse(any(k.startswith(media.FILMS_PREFIX) or k.startswith(media.P62_PREFIX) for k in keys))

    def test_a_missing_or_empty_file_stops_and_names_it(self):
        (self.dir / "loop.mp4").unlink()
        (self.dir / "film.vtt").write_bytes(b"")
        with self.assertRaises(SystemExit) as cm:
            media.p62_film_items(self.dir)
        self.assertIn("loop.mp4", str(cm.exception))
        self.assertIn("film.vtt", str(cm.exception))

    def test_uploads_then_checks_and_a_second_run_sends_nothing(self):
        b = FakeBucket()
        bad, lines = self.run_film(b)
        self.assertEqual((bad, len(b.puts)), (0, 7))
        self.assertTrue(all(l.startswith("PASS uploaded onewishdubplate/p62/films/v1/") for l in lines))
        o = b.objects["onewishdubplate/p62/films/v1/film.srt"]
        self.assertEqual((o["ContentType"], o["CacheControl"]), ("application/x-subrip; charset=utf-8", media.CACHE))
        b.puts.clear()
        self.assertEqual(self.run_film(b)[0], 0)
        self.assertEqual(b.puts, [])

    def test_a_changed_cut_stops_before_anything_is_sent(self):
        b = FakeBucket()
        self.run_film(b)
        b.puts.clear()
        (self.dir / "film-16x9.mp4").write_bytes(b"recut")
        with self.assertRaises(SystemExit):
            self.run_film(b)
        self.assertEqual(b.puts, [])

    def test_p02s_film_items_are_refused_under_the_p62_prefix(self):
        with self.assertRaises(AssertionError):
            self.run_film(FakeBucket(), media.film_items(self.dir))

    def test_manifest_block_is_its_own_and_leaves_the_others_alone(self):
        its = media.p62_film_items(self.dir)
        block = media.p62_film_block(its)
        self.assertTrue(block.startswith(media.P62_FILM_BEGIN + "\n## Line art test film on the media host\n"))
        self.assertTrue(block.endswith(media.P62_FILM_END + "\n"))
        self.assertEqual(block.count("\n| `onewishdubplate/p62/films/v1/"), 7)
        self.assertIn("p62-film --manifest", block)
        md = "# Media\n\n" + media.BEGIN + "\n## R2 mirror\n" + media.END + "\n"
        films = media.films_block(media.film_items(self.dir))
        both = media.with_films(md, films)
        once = media.with_block(both, block, media.P62_FILM_BEGIN, media.P62_FILM_END)
        self.assertEqual(media.with_block(once, block, media.P62_FILM_BEGIN, media.P62_FILM_END), once)
        self.assertEqual(media.with_films(once, films), once)
        self.assertLess(once.index(media.P62_FILM_END), once.index(media.BEGIN))
        self.assertEqual(once.replace(block + "\n", "", 1), both)

    def test_manifest_command_writes_and_dry_run_does_not(self):
        its = media.p62_film_items(self.dir)
        with mock.patch.object(media, "ROOT", self.dir):
            with contextlib.redirect_stdout(io.StringIO()):
                media.cmd_p62_film_manifest(its, dry=True)
            self.assertFalse((self.dir / "MEDIA.md").exists())
            with contextlib.redirect_stdout(io.StringIO()):
                media.cmd_p62_film_manifest(its)
                first = (self.dir / "MEDIA.md").read_text()
                media.cmd_p62_film_manifest(its)
            self.assertEqual((self.dir / "MEDIA.md").read_text(), first)
        self.assertEqual(first.count(media.P62_FILM_BEGIN), 1)


if __name__ == "__main__":
    unittest.main()

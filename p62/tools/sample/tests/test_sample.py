import hashlib
import json
import re
import tempfile
import unittest
from collections import Counter
from pathlib import Path

from pack.tests import helpers
from sample import build
from sample import selection as select

ARMS = ["L", "Hd", "Hp", "C", "N"]
WISHES = [f"s{i:02d}" for i in range(1, 11)]


def fake_clips(seeds=(6201, 6202)):
    return [{"id": f"{a}-{w}-seed{s}", "arm": a, "wish_id": w, "seed": s, "path": f"/x/{a}/{w}-seed{s}.mp4",
             "sha256": "0", "wish": f"W {w}", "grant": "g", "price": "p", "price_at_seconds": 2}
            for a in ARMS for w in WISHES for s in seeds]


class SelectTest(unittest.TestCase):
    def test_four_per_arm_and_each_wish_twice(self):
        for seed in (62, 7, 123):
            ch = select.choose(fake_clips(), seed)
            self.assertEqual(len(ch), 20)
            self.assertEqual(Counter(c["arm"] for c in ch), {a: 4 for a in ARMS})
            self.assertEqual(Counter(c["wish_id"] for c in ch), {w: 2 for w in WISHES})
            self.assertEqual(len({c["id"] for c in ch}), 20)

    def test_stable_for_a_seed_and_different_for_another(self):
        a = [c["id"] for c in select.choose(fake_clips(), 62)]
        self.assertEqual(a, [c["id"] for c in select.choose(fake_clips(), 62)])
        self.assertNotEqual(a, [c["id"] for c in select.choose(fake_clips(), 63)])

    def test_lower_seed_by_default_and_the_map_when_given(self):
        self.assertEqual({c["seed"] for c in select.choose(fake_clips(), 62)}, {6201})
        fs = {w: 6202 for w in WISHES}
        self.assertEqual({c["seed"] for c in select.choose(fake_clips(), 62, first_seeds=fs)}, {6202})

    def test_refuses_when_a_main_clip_is_missing(self):
        clips = [c for c in fake_clips() if not (c["arm"] == "N" and c["wish_id"] == "s03")]
        with self.assertRaises(select.Refused):
            select.choose(clips, 62)

    def test_calibration_takes_the_first_n_of_a_shuffle(self):
        cal = [{"id": f"x{i}", "arm": "cal", "wish_id": f"n{i}", "seed": 0, "path": "p", "sha256": "0",
                "wish": "", "grant": "", "price": ""} for i in range(10)]
        a = select.choose(cal, 62, arms="cal", count=6)
        self.assertEqual(len(a), 6)
        self.assertEqual([c["id"] for c in a], [c["id"] for c in select.choose(cal, 62, arms="cal", count=6)])


class BuildTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.root = Path(cls.tmp.name)
        cls.lst, cls.clips = helpers.make_list(cls.root / "src", arms=tuple(ARMS), wishes=tuple(WISHES), seeds=(6201, 6202))
        (cls.root / "brief.md").write_text("Count what you see.\n\n- one **thing**\n- <script>no</script>\n")

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    def run_build(self, name, *extra):
        out, kd = self.root / name, self.root / f"{name}-key"
        self.assertEqual(build.main(["build", "--clips", str(self.lst), "--seed", "62", "--brief", str(self.root / "brief.md"),
                                     "--keydir", str(kd), "--out", str(out), *extra]), 0)
        return out, kd

    def test_main_build_has_no_arm_id_seed_or_path_and_a_valid_sample_json(self):
        out, kd = self.run_build("main")
        doc = json.loads((out / "sample.json").read_text())
        self.assertEqual(doc["version"], build.VERSION)
        self.assertEqual(len(doc["clips"]), 20)
        codes = [c["code"] for c in doc["clips"]]
        self.assertEqual(len(set(codes)), 20)
        for c in doc["clips"]:
            self.assertRegex(c["code"], r"^s-[abcdefghjkmnpqrstuvwxyz23456789]{4}$")
            self.assertEqual(set(c), {"code", "wish", "grant", "price"})
            for suffix in (".mp4", "-start.png", "-end.png"):
                self.assertTrue((out / "media" / f"{c['code']}{suffix}").exists())
        for p in ("pass1", "pass2", "pass3"):
            self.assertEqual(sorted(doc["orders"][p]), sorted(codes))
        self.assertEqual(len({tuple(doc["orders"][p]) for p in doc["orders"]}), 3)
        arm_rx = re.compile(r"(?<![A-Za-z0-9])(L|Hd|Hp|C|N)(?![A-Za-z0-9])")
        for p in out.rglob("*"):
            if not p.is_file():
                continue
            self.assertIsNone(arm_rx.search(str(p.relative_to(out))), p)
            if p.suffix in (".html", ".json"):
                text = p.read_text()
                for c in self.clips:
                    self.assertNotIn(c["id"], text)
                    self.assertNotIn(c["path"], text)
                self.assertNotRegex(text, r"seed\d")
                if p.suffix == ".json":
                    self.assertIsNone(arm_rx.search(text))
        key = json.loads((kd / "sample-key.json").read_text())
        self.assertEqual({e["code"] for e in key["entries"]}, set(codes))
        self.assertEqual((kd / "sample-key.sha256").read_text().split()[0],
                         hashlib.sha256((kd / "sample-key.json").read_bytes()).hexdigest())
        self.assertEqual(build.main(["build", "--clips", str(self.lst), "--seed", "62", "--brief", str(self.root / "brief.md"),
                                     "--keydir", str(kd), "--out", str(self.root / "again")]), 2)

    def test_media_is_a_byte_copy_and_frames_are_full_size(self):
        from PIL import Image
        out, kd = self.run_build("copy")
        doc = json.loads((out / "sample.json").read_text())
        code = doc["clips"][0]["code"]
        entry = next(e for e in json.loads((kd / "sample-key.json").read_text())["entries"] if e["code"] == code)
        src = next(c for c in self.clips if c["id"] == entry["clip_id"])
        self.assertEqual((out / "media" / f"{code}.mp4").read_bytes(), Path(src["path"]).read_bytes())
        self.assertEqual(Image.open(out / "media" / f"{code}-start.png").size, (96, 54))
        self.assertEqual(len(list((out / "media").glob("*.mp4"))), 20)

    def test_two_builds_are_byte_identical(self):
        a, _ = self.run_build("det-a")
        b, _ = self.run_build("det-b")
        names = sorted(str(p.relative_to(a)) for p in a.rglob("*") if p.is_file())
        self.assertEqual(names, sorted(str(p.relative_to(b)) for p in b.rglob("*") if p.is_file()))
        for n in names:
            self.assertEqual((a / n).read_bytes(), (b / n).read_bytes(), n)

    def test_brief_is_escaped_and_rendered(self):
        out, _ = self.run_build("brief")
        html = (out / "index.html").read_text()
        self.assertIn("<strong>thing</strong>", html)
        self.assertNotIn("<script>no</script>", html)
        self.assertIn("&lt;script&gt;no&lt;/script&gt;", html)

    def test_page_wording_and_answer_shape(self):
        out, _ = self.run_build("wording")
        html = (out / "index.html").read_text()
        self.assertEqual(build.VERSION, "1.2")
        for text in ("By the end of the clip, how many things had appeared or vanished that nobody asked for? Count only what was different at the end.",
                     "How many things came and went before the end, that nobody asked for?",
                     "Added, that nobody asked for", "Removed, that nobody asked for", "Altered, that nobody asked for"):
            self.assertIn(text, html)
        self.assertIn("pass1: {unasked: a.p1.unasked ?? null, transient: a.p1.transient ?? null,", html)
        self.assertIn("isCount(a.unasked) && isCount(a.transient)", html)

    def test_calibration_build(self):
        cal = [dict(c, arm="cal") for c in self.clips[:10]]
        lst = self.root / "cal.json"
        lst.write_text(json.dumps({"version": 1, "clips": cal}))
        out, kd = self.root / "cal-out", self.root / "cal-key"
        self.assertEqual(build.main(["build", "--clips", str(lst), "--seed", "62", "--brief", str(self.root / "brief.md"),
                                     "--keydir", str(kd), "--out", str(out), "--arms", "cal", "--count", "6"]), 0)
        self.assertEqual(len(json.loads((out / "sample.json").read_text())["clips"]), 6)


class MarkdownTest(unittest.TestCase):
    def test_paragraphs_lists_bold(self):
        from sample import page
        h = page.brief_html("Para **one**.\nsame para\n\n- a\n- b\n\nLast.")
        self.assertEqual(h, "<p>Para <strong>one</strong>. same para</p>\n<ul><li>a</li><li>b</li></ul>\n<p>Last.</p>")


if __name__ == "__main__":
    unittest.main()

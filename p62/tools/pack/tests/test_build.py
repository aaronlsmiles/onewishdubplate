import hashlib
import json
import re
import subprocess
import tempfile
import unittest
from pathlib import Path

import numpy as np
from PIL import Image

from pack import build, frames
from pack.tests import helpers


def run(*argv):
    return build.main([str(a) for a in argv])


class BuildTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.root = Path(cls.tmp.name)
        cls.lst, cls.clips = helpers.make_list(cls.root / "src", n=9)  # 12 clips
        (cls.root / "brief.md").write_text("Count what you see.\n")
        (cls.root / "ex").mkdir()
        (cls.root / "ex" / "one.md").write_text("an example\n")

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    def key(self, name, seed=62, **kw):
        d = self.root / name
        extra = []
        for k, v in kw.items():
            extra += [f"--{k.replace('_', '-')}", v]
        self.assertEqual(run("key", "--clips", self.lst, "--seed", seed, "--out", d, *extra), 0)
        return d

    def test_key_codes_unique_stable_and_stage_private(self):
        d = self.key("k1")
        key = json.loads((d / "key.json").read_text())
        codes = [e["code"] for s in key["stages"].values() for e in s]
        self.assertEqual(len(codes), 36)
        self.assertEqual(len(set(codes)), 36)
        self.assertEqual(len({c[2:] for c in codes}), 36)
        for e in key["stages"]["glance"]:
            self.assertRegex(e["code"], r"^g-[abcdefghjkmnpqrstuvwxyz23456789]{4}$")
        d2 = self.key("k1b")
        self.assertEqual((d / "key.json").read_bytes(), (d2 / "key.json").read_bytes())
        sha = (d / "key.sha256").read_text().split()
        self.assertEqual(sha[0], hashlib.sha256((d / "key.json").read_bytes()).hexdigest())
        self.assertEqual(sha[1], "key.json")

    def test_other_seed_other_order_and_stages_differ(self):
        a = json.loads((self.key("k2") / "key.json").read_text())["stages"]
        b = json.loads((self.key("k3", seed=63) / "key.json").read_text())["stages"]
        ids = lambda s: [e["clip_id"] for e in s]
        self.assertNotEqual(ids(a["glance"]), ids(b["glance"]))
        self.assertNotEqual(ids(a["glance"]), ids(a["inspect"]))
        self.assertNotEqual(ids(a["inspect"]), ids(a["price"]))

    def test_batches_cut_by_size(self):
        key = json.loads((self.key("k4", glance_batch="5", inspect_batch="4", price_batch="12") / "key.json").read_text())
        counts = lambda s: [sum(1 for e in key["stages"][s] if e["batch"] == b) for b in sorted({e["batch"] for e in key["stages"][s]})]
        self.assertEqual(counts("glance"), [5, 5, 2])
        self.assertEqual(counts("inspect"), [4, 4, 4])
        self.assertEqual(counts("price"), [12])

    def test_key_is_never_overwritten(self):
        d = self.key("k5")
        self.assertEqual(run("key", "--clips", self.lst, "--seed", 62, "--out", d), 2)

    def build_glance(self, kd, out, examples=True):
        args = ["glance", "--clips", self.lst, "--key", kd / "key.json", "--brief", self.root / "brief.md", "--out", out]
        if examples:
            args += ["--examples", self.root / "ex"]
        self.assertEqual(run(*args), 0)

    def test_glance_pack_contents_and_determinism(self):
        kd = self.key("k6", glance_batch="5")
        a, b = self.root / "ga", self.root / "gb"
        self.build_glance(kd, a)
        self.build_glance(kd, b)
        files = lambda r: sorted(str(p.relative_to(r)) for p in r.rglob("*") if p.is_file())
        self.assertEqual(files(a), files(b))
        for f in files(a):
            self.assertEqual((a / f).read_bytes(), (b / f).read_bytes(), f)
        self.assertEqual((a / "batch-01" / "brief.md").read_bytes(), (self.root / "brief.md").read_bytes())
        self.assertTrue((a / "batch-01" / "examples" / "one.md").exists())
        key = json.loads((kd / "key.json").read_text())
        e = key["stages"]["glance"][0]
        im = Image.open(a / "batch-01" / f"{e['code']}.png")
        self.assertEqual(im.size, (640, 5 * 360 + 4 * 6))
        items = (a / "batch-01" / "items.md").read_text()
        self.assertIn(f"## {e['code']}", items)
        self.assertEqual(sorted(p.name for p in (a / "batch-03").glob("*.png")).__len__(), 2)

    def test_items_carry_no_arm_id_or_path(self):
        kd = self.key("k7")
        out = self.root / "g7"
        self.build_glance(kd, out, examples=False)
        text = (out / "batch-01" / "items.md").read_text()
        for c in self.clips:
            self.assertNotIn(c["id"], text)
            self.assertNotIn(c["path"], text)
        self.assertNotRegex(text, r"seed|\bL\b|\bC\b")
        self.assertEqual(run("verify", "--clips", self.lst, "--key", kd / "key.json", "--out", out,
                             "--brief", self.root / "brief.md"), 0)

    def test_glance_refuses_a_changed_clip_and_a_used_folder(self):
        kd = self.key("k8")
        out = self.root / "g8"
        self.build_glance(kd, out, examples=False)
        self.assertEqual(run("glance", "--clips", self.lst, "--key", kd / "key.json", "--brief", self.root / "brief.md",
                             "--out", out), 2)

    def test_price_pack(self):
        kd = self.key("k9", price_batch="5")
        out = self.root / "p9"
        self.assertEqual(run("price", "--clips", self.lst, "--key", kd / "key.json", "--brief", self.root / "brief.md",
                             "--out", out), 0)
        key = json.loads((kd / "key.json").read_text())
        e = key["stages"]["price"][0]
        self.assertEqual(Image.open(out / "batch-01" / f"{e['code']}.png").size, (1286, 726))
        text = (out / "batch-01" / "items.md").read_text()
        self.assertIn("Wish:", text)
        self.assertNotIn("Grant:", text)
        self.assertNotIn("Price:", text)

    def glance_results(self, repo, key, counters=("anna", "ben"), commit=True, skip_last=False):
        repo = Path(repo)
        repo.mkdir(parents=True, exist_ok=True)
        subprocess.run(["git", "init", "-q"], cwd=repo, check=True)
        codes = [e["code"] for e in key["stages"]["glance"]]
        if skip_last:
            codes = codes[:-1]
        for who in counters:
            (repo / who).mkdir()
            (repo / who / "batch-01.json").write_text(json.dumps(
                {"mode": "glance", "clips": [{"code": c} for c in codes], "unreadable": []}))
        if commit:
            subprocess.run(["git", "add", "."], cwd=repo, check=True)
            subprocess.run(["git", "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "x"], cwd=repo, check=True)
        return repo

    def inspect_args(self, kd, out, results):
        return ["inspect", "--clips", self.lst, "--key", kd / "key.json", "--brief", self.root / "brief.md",
                "--glance-results", results, "--out", out]

    def test_inspect_refuses_without_committed_complete_results(self):
        kd = self.key("k10")
        key = json.loads((kd / "key.json").read_text())
        cases = {"uncommitted": dict(commit=False), "one counter": dict(counters=("anna",)),
                 "missing code": dict(skip_last=True)}
        for name, kw in cases.items():
            repo = self.glance_results(self.root / f"r-{name.replace(' ', '')}", key, **kw)
            out = self.root / f"i-{name.replace(' ', '')}"
            self.assertEqual(run(*self.inspect_args(kd, out, repo)), 2, name)
            self.assertFalse(out.exists(), name)
        repo = self.glance_results(self.root / "r-edit", key)
        (repo / "anna" / "batch-01.json").write_text("{}")
        self.assertEqual(run(*self.inspect_args(kd, self.root / "i-edit", repo)), 2)

    def test_inspect_pack_sizes_and_unresampled_pixels(self):
        kd = self.key("k11", inspect_batch="5")
        key = json.loads((kd / "key.json").read_text())
        repo = self.glance_results(self.root / "r-ok", key)
        out = self.root / "i-ok"
        self.assertEqual(run(*self.inspect_args(kd, out, repo)), 0)
        e = key["stages"]["inspect"][0]
        clip = next(c for c in self.clips if c["id"] == e["clip_id"])
        n, _ = frames.probe(clip["path"])
        got = frames.frames_at(clip["path"], [0, n - 1])
        h, w = got[0].shape[:2]
        row = np.asarray(Image.open(out / "batch-01" / f"{e['code']}-rowB.png").convert("RGB"))
        self.assertEqual(row.shape, (20 + 2 * (h // 3) + 12, 28 + w + 8, 3))
        rh = h // 3
        self.assertTrue(np.array_equal(row[20:20 + rh, 28:28 + frames.cut(w, 1)], got[0][rh:2 * rh, :frames.cut(w, 1)]))
        self.assertEqual(sorted(p.name for p in (out / "batch-01").glob(f"{e['code']}-*")),
                         [f"{e['code']}-row{r}.png" for r in "ABC"])
        self.assertIn(f"{e['code']}-rowA.png", (out / "batch-01" / "items.md").read_text())

    def test_verify_catches_a_leak_and_a_missing_file_and_a_changed_brief(self):
        kd = self.key("k12")
        out = self.root / "g12"
        self.build_glance(kd, out, examples=False)
        v = lambda: run("verify", "--clips", self.lst, "--key", kd / "key.json", "--out", out, "--brief", self.root / "brief.md")
        self.assertEqual(v(), 0)
        items = out / "batch-01" / "items.md"
        original = items.read_text()
        items.write_text(original + "\nArm: C\n")
        self.assertEqual(v(), 1)
        items.write_text(original + f"\n{self.clips[0]['id']}\n")
        self.assertEqual(v(), 1)
        items.write_text(original)
        self.assertEqual(v(), 0)
        (out / "batch-01" / "brief.md").write_text("changed\n")
        self.assertEqual(v(), 1)
        (out / "batch-01" / "brief.md").write_text((self.root / "brief.md").read_text())
        png = next((out / "batch-01").glob("g-*.png"))
        saved = png.read_bytes()
        png.unlink()
        self.assertEqual(v(), 1)
        png.write_bytes(saved)
        leaky = out / "batch-01" / "seed6201.png"
        leaky.write_bytes(saved)
        self.assertEqual(v(), 1)

    def test_clips_command_reads_the_swap_answers(self):
        root = self.root / "repo"
        for arm in ("L", "C"):
            (root / "p62/runs/clips" / arm).mkdir(parents=True)
            helpers.make_clip(root / "p62/runs/clips" / arm / "s01-seed6201.mp4")
        (root / "p62/runs/swap").mkdir(parents=True)
        (root / "p62/runs/swap/swap-answers.json").write_text(json.dumps({"version": 1, "answers": [{
            "seed": "s01", "wish": {"text": "Let it rain.", "paid_by": None, "term": None}, "price_at_seconds": 2,
            "answer": {"grant": {"text": "G."}, "price": {"text": "P."}}}]}))
        out = self.root / "list.json"
        self.assertEqual(run("clips", "--root", root, "--answers", root / "p62/runs/swap/swap-answers.json", "--out", out), 0)
        doc = json.loads(out.read_text())
        self.assertEqual([c["id"] for c in doc["clips"]], ["C-s01-seed6201", "L-s01-seed6201"])
        c = doc["clips"][0]
        self.assertEqual((c["wish"], c["grant"], c["price"], c["seed"]), ("Let it rain.", "G.", "P.", 6201))
        self.assertEqual(c["path"], "p62/runs/clips/C/s01-seed6201.mp4")
        self.assertEqual(c["sha256"], hashlib.sha256((root / c["path"]).read_bytes()).hexdigest())


if __name__ == "__main__":
    unittest.main()

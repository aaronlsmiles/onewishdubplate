import json
import shutil
import tempfile
import unittest
from pathlib import Path

from tally import cli
from tally.tests.helpers import Run


class SampleTest(unittest.TestCase):
    def setUp(self):
        self.root = Path(tempfile.mkdtemp())
        r = self.run_ = Run(self.root)
        r.add_clips()
        r.build_key()
        r.write_counter("inspect", "c1", lambda c: {"added": 2, "altered": 1})
        r.write_counter("inspect", "c2", lambda c: {"added": 3, "altered": 1})
        r.write_counter("glance", "c1", lambda c: {"added": 1})
        r.write_counter("glance", "c2", lambda c: {"added": 2})
        self.price = r.write_price(lambda c: "yes" if c["arm"] == "L" else "no")
        self.chosen = [next(c for c in r.clips if c["arm"] == arm and c["seed"] == 1) for arm in ("L", "Hd", "Hp", "C")]
        entries = [{"code": f"s-{n:04d}", "clip_id": c["id"], "arm": c["arm"], "wish_id": c["wish_id"], "seed": c["seed"]}
                   for n, c in enumerate(self.chosen)]
        text = json.dumps({"sample_id": "smp-x", "entries": entries})
        (self.root / "sample-key.json").write_text(text)
        self.entries = entries

    def tearDown(self):
        shutil.rmtree(self.root)

    def answers(self, unasked, added, removed, altered, costs, transient=(0, 0, 0, 0), drop=False):
        out = {}
        for e, u, a, rm, al, co, tr in zip(self.entries, unasked, added, removed, altered, costs, transient):
            out[e["code"]] = {"pass1": {"unasked": u, "playback_error": False, **({} if drop else {"transient": tr})},
                              "pass2": {"added": a, "removed": rm, "altered": al, "colour": "none",
                                        "blue_strokes": "none in this clip", "promoted": 0, "note": ""},
                              "pass3": {"costs": co, "cost": ""}}
        p = self.root / "answers.json"
        p.write_text(json.dumps({"sample_id": "smp-x", "answers": out}))
        return p

    def go(self, answers, price=True):
        g, i = self.run_.dirs()
        out = self.root / "sample-compare.json"
        argv = ["sample", "--answers", str(answers), "--sample-key", str(self.root / "sample-key.json"),
                "--clips", str(self.run_.clips_path), "--key", str(self.run_.keydir / "key.json"),
                "--glance", str(g), "--inspect", str(i), "--root", str(self.root), "--out", str(out)]
        if price:
            argv += ["--price", str(self.price)]
        return cli.main(argv), out

    def test_pairings_and_price_agreement(self):
        # His glance counts 1,1,2,3 against c1 (1) and c2 (2); added+removed 2,3,2,5 against c1 (2) and c2 (3).
        a = self.answers([1, 1, 2, 3], [2, 2, 1, 5], [0, 1, 1, 0], [1, 1, 1, 1], ["yes", "no", "no", "no"])
        rc, out = self.go(a)
        self.assertEqual(rc, 0)
        r = json.loads(out.read_text())
        g1 = r["pairings"]["glance_vs_M2"]["c1"]
        self.assertEqual(g1["n"], 4)
        self.assertEqual(g1["equal"], 0.5)
        self.assertEqual(g1["within_1"], 0.75)
        self.assertAlmostEqual(g1["mean_diff"], (0 + 0 + 1 + 2) / 4)
        i2 = r["pairings"]["inspect_vs_M1"]["c2"]
        self.assertAlmostEqual(i2["mean_diff"], (-1 + 0 + -1 + 2) / 4)
        self.assertEqual(r["pairings"]["altered_vs_M3"]["c1"]["equal"], 1.0)
        # Reader says yes for L only; the first chosen clip is arm L.
        self.assertEqual(self.chosen[0]["arm"], "L")
        self.assertEqual(r["price"]["agree"], 1.0)
        self.assertEqual(r["price"]["n"], 4)

    def test_transient_pairing(self):
        r_ = self.run_
        r_.write_counter("glance", "c1", lambda c: {"added": 1, "transient": 1})
        r_.write_counter("glance", "c2", lambda c: {"added": 2, "transient": 2})
        a = self.answers([1] * 4, [1] * 4, [0] * 4, [1] * 4, ["no"] * 4, transient=(1, 2, 3, 0))
        rc, out = self.go(a)
        self.assertEqual(rc, 0)
        t = json.loads(out.read_text())["pairings"]["transient_vs_glance_transient"]
        self.assertEqual(t["c1"]["equal"], 0.25)
        self.assertAlmostEqual(t["c2"]["mean_diff"], (-1 + 0 + 1 - 2) / 4)

    def test_a_missing_pass1_transient_is_an_error(self):
        a = self.answers([1] * 4, [1] * 4, [0] * 4, [1] * 4, ["no"] * 4, drop=True)
        self.assertEqual(self.go(a)[0], 2)

    def test_nulls_are_skipped_and_price_is_optional(self):
        a = self.answers([None, 1, 1, 1], [1, 1, 1, 1], [0, 0, 0, 0], [0, 0, 0, 0], [None, "no", "no", "no"])
        rc, out = self.go(a, price=False)
        self.assertEqual(rc, 0)
        r = json.loads(out.read_text())
        self.assertEqual(r["pairings"]["glance_vs_M2"]["c1"]["n"], 3)
        self.assertNotIn("price", r)

    def test_a_missing_clip_code_is_refused(self):
        a = self.answers([1, 1, 1, 1], [1] * 4, [0] * 4, [0] * 4, ["no"] * 4)
        k = self.root / "sample-key.json"
        doc = json.loads(k.read_text())
        doc["entries"][0]["clip_id"] = "nope"
        k.write_text(json.dumps(doc))
        self.assertEqual(self.go(a)[0], 2)


if __name__ == "__main__":
    unittest.main()

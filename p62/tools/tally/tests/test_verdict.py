import json
import shutil
import tempfile
import unittest
from pathlib import Path

from tally import cli, loading
from tally.tests.helpers import ARMS, SECOND, WISHES, Run

ABSENT = ("s06", "s08", "s09")


class VerdictBase(unittest.TestCase):
    def setUp(self):
        self.root = Path(tempfile.mkdtemp())
        self.run_ = Run(self.root)
        self.run_.add_clips()
        self.run_.build_key()

    def tearDown(self):
        shutil.rmtree(self.root)

    def populate(self, m1, m2=None, m3=None, extra=None, c2=None):
        """m1, m2, m3: functions (arm, wish, seed) -> count. c2 overrides the second counter's m1/m2."""
        m2 = m2 or m1
        m3 = m3 or (lambda *a: 0)
        extra = extra or (lambda c: {})
        for name, (f1, f2) in {"c1": (m1, m2), "c2": (c2 or (m1, m2))}.items():
            self.run_.write_counter("inspect", name, lambda c, f1=f1: {
                "added": f1(c["arm"], c["wish_id"], c["seed"]),
                "altered": m3(c["arm"], c["wish_id"], c["seed"]), **extra(c)})
            self.run_.write_counter("glance", name, lambda c, f2=f2: {
                "added": f2(c["arm"], c["wish_id"], c["seed"])})

    def verdict(self, price=None):
        g, i = self.run_.dirs()
        out = self.root / "out"
        argv = ["verdict", "--clips", str(self.run_.clips_path), "--key", str(self.run_.keydir / "key.json"),
                "--glance", str(g), "--inspect", str(i), "--second-seeds", str(self.run_.second_path),
                "--root", str(self.root), "--out", str(out)]
        if price:
            argv += ["--price", str(price)]
        rc = cli.main(argv)
        return rc, out

    def result(self, **kw):
        rc, out = self.verdict(**kw)
        self.assertEqual(rc, 0)
        return json.loads((out / "verdict.json").read_text())


class RulesTest(VerdictBase):
    def test_a1_meets_and_reads_line_art_makes_more_mistakes(self):
        self.populate(lambda a, w, s: 3 if a == "L" else 0)
        v = self.result()["registered"]
        self.assertTrue(v["M1"]["comparisons"]["L>Hd"]["meets"])
        self.assertEqual(v["A1"]["reading"], "line art makes more mistakes")
        self.assertEqual(v["A2"]["reading"], "line art makes more mistakes")
        c = v["M1"]["comparisons"]["L>Hd"]
        self.assertEqual((c["direction"], c["gap"], v["M1"]["floor"]), (10, 30, 0))

    def test_texture_hides_mistakes_when_only_the_glance_meets(self):
        self.populate(lambda a, w, s: 0, m2=lambda a, w, s: 3 if a == "L" else 0)
        v = self.result()["registered"]
        self.assertEqual(v["A1"]["reading"], "texture hides mistakes")

    def test_medium_isnt_the_cause_and_inspection_only(self):
        self.populate(lambda a, w, s: 0)
        self.assertEqual(self.result()["registered"]["A1"]["reading"], "the medium isn't the cause")

    def test_inspection_only_reading(self):
        self.populate(lambda a, w, s: 3 if a == "L" else 0, m2=lambda a, w, s: 0)
        self.assertIn("inspection only", self.result()["registered"]["A1"]["reading"])

    def test_the_floor_blocks_a_gap_that_does_not_beat_it(self):
        # L is 3 at the first seed and 0 at the second: floor 30, gap 30, and 30 is not above 30.
        self.populate(lambda a, w, s: 3 if (a == "L" and s != SECOND) else 0)
        c = self.result()["registered"]["M1"]["comparisons"]["L>Hd"]
        self.assertEqual((c["gap"], c["direction"]), (30, 10))
        self.assertFalse(c["meets"])
        self.assertEqual(self.result()["registered"]["M1"]["floor"], 30)
        self.assertFalse(self.result()["registered"]["M1"]["comparisons"]["L>Hd"]["meets_under_floor_abs"])

    def test_the_registered_floor_is_the_signed_sum_not_the_absolute_sums(self):
        # L' differs from L by +1 on five wishes and -1 on five: signed sum 0, absolute sums 10.
        self.populate(lambda a, w, s: (1 if s != SECOND else (0 if w in WISHES[:5] else 2)) if a == "L" else 0)
        e = self.result()["registered"]["M1"]
        self.assertEqual((e["floor"], e["floor_abs"]), (0, 10))
        self.assertEqual((e["signed_L_minus_Lp"], e["abs_L_minus_Lp"]), (0, 10))
        c = e["comparisons"]["L>Hd"]
        self.assertEqual(c["gap"], 10)
        self.assertTrue(c["meets"])
        self.assertFalse(c["meets_under_floor_abs"])

    def test_direction_needs_seven_wishes(self):
        self.populate(lambda a, w, s: 30 if (a == "L" and w in WISHES[:6]) else 0)
        c = self.result()["registered"]["M1"]["comparisons"]["L>Hd"]
        self.assertEqual(c["direction"], 6)
        self.assertFalse(c["meets"])

    def test_not_separable_when_the_floor_is_over_half_the_larger_sum(self):
        def m(a, w, s):
            if a == "L":
                return 1 if s != SECOND else (0 if w in WISHES[:8] else 1)
            return 0
        self.populate(m)
        v = self.result()["registered"]["M1"]
        self.assertEqual(v["floor"], 8)
        self.assertTrue(v["comparisons"]["L>Hd"]["not_separable"])
        self.assertIn("registered: signed sums", (self.root / "out" / "verdict.md").read_text())
        self.assertIn("per-wish absolute sums (description)", (self.root / "out" / "verdict.md").read_text())

    def test_counter_dependent_when_the_three_views_disagree(self):
        a = lambda a, w, s: 3 if a == "L" else 0
        self.populate(a, c2=(lambda a, w, s: 0, lambda a, w, s: 0))
        r = self.result()
        self.assertTrue(r["counter_dependent"])
        self.assertIn("A1", r["counter_dependent_in"])
        self.assertTrue(r["registered"]["M1"]["comparisons"]["L>Hd"]["meets"])
        self.assertFalse(r["by_counter"]["c2"]["M1"]["comparisons"]["L>Hd"]["meets"])

    def test_agreeing_views_are_not_counter_dependent(self):
        self.populate(lambda a, w, s: 3 if a == "L" else 0)
        self.assertFalse(self.result()["counter_dependent"])


class BCellTest(VerdictBase):
    def cell(self, m1, extra=None):
        self.populate(m1, extra=extra)
        return self.result()["registered"]["B"]

    def test_n_above_c_is_cell_ii(self):
        self.assertEqual(self.cell(lambda a, w, s: 3 if a == "N" else 0)["cell"], "ii")

    def test_c_above_n_is_cell_iv(self):
        self.assertEqual(self.cell(lambda a, w, s: 3 if a == "C" else 0)["cell"], "iv")

    def test_otherwise_c_matches_n_and_iii_holds_when_l_is_above_both(self):
        b = self.cell(lambda a, w, s: 3 if a == "L" else 0)
        self.assertEqual(b["cell"], "C~N")
        self.assertTrue(b["iii"])
        self.assertFalse(b["i"])

    def test_i_holds_when_c_promotes_more_than_n(self):
        b = self.cell(lambda a, w, s: 0, extra=lambda c: {"promoted": 2 if c["arm"] == "C" else 0})
        self.assertEqual(b["cell"], "C~N")
        self.assertTrue(b["i"])
        self.assertFalse(b["iii"])
        self.assertEqual(b["promoted_C"], 20)

    def test_neither_holds(self):
        b = self.cell(lambda a, w, s: 0)
        self.assertFalse(b["i"] or b["iii"])


class TablesTest(VerdictBase):
    def test_sums_hidden_share_and_subtables(self):
        self.populate(lambda a, w, s: 4 if a == "L" else 0, m2=lambda a, w, s: 1 if a == "L" else 0,
                      m3=lambda a, w, s: 1 if a == "C" else 0)
        r = self.result()
        self.assertEqual(r["tables"]["M1"]["sum"]["L"], 40)
        self.assertEqual(r["tables"]["M2"]["sum"]["L"], 10)
        self.assertEqual(r["tables"]["M3"]["sum"]["C"], 10)
        self.assertAlmostEqual(r["hidden_share"]["L"], 0.75)
        self.assertIsNone(r["hidden_share"]["Hd"])
        self.assertEqual(r["subtables"]["absent"]["M1"]["sum"]["L"], 12)
        self.assertEqual(r["subtables"]["other"]["M1"]["sum"]["L"], 28)
        self.assertTrue((self.root / "out" / "verdict.md").read_text().startswith("#"))

    def test_the_mean_of_two_counters_is_the_registered_value(self):
        self.populate(lambda a, w, s: 4 if a == "L" else 0, c2=(lambda a, w, s: 2 if a == "L" else 0,) * 2)
        self.assertEqual(self.result()["tables"]["M1"]["sum"]["L"], 30)

    def test_price_table(self):
        self.populate(lambda a, w, s: 0)
        d = self.run_.write_price(lambda c: "yes" if (c["arm"] == "L" and c["wish_id"] in ABSENT) else "no")
        r = self.result(price=d)
        self.assertEqual(r["price"]["yes_per_arm"]["L"], 3)
        self.assertEqual(r["price"]["absent"]["yes_per_arm"]["L"], 3)
        self.assertEqual(r["price"]["other"]["yes_per_arm"]["L"], 0)
        self.assertEqual(r["price"]["per_wish"]["L"]["s06"], "yes")

    def test_price_refuses_a_missing_code(self):
        self.populate(lambda a, w, s: 0)
        d = self.run_.write_price(lambda c: "no")
        f = d / "batch-00.json"
        doc = json.loads(f.read_text())
        doc["items"].pop()
        f.write_text(json.dumps(doc))
        rc, _ = self.verdict(price=d)
        self.assertEqual(rc, 2)


class RefusalTest(VerdictBase):
    def test_a_tampered_key_is_refused(self):
        self.populate(lambda a, w, s: 0)
        k = self.run_.keydir / "key.json"
        k.write_text(k.read_text().replace('"seed": 62', '"seed": 63'))
        self.assertEqual(self.verdict()[0], 2)

    def test_a_missing_code_is_refused(self):
        self.populate(lambda a, w, s: 0)
        f = self.root / "inspect" / "c2" / "batch-01.json"
        doc = json.loads(f.read_text())
        doc["clips"].pop()
        f.write_text(json.dumps(doc))
        self.assertEqual(self.verdict()[0], 2)

    def test_a_changed_clip_is_refused(self):
        self.populate(lambda a, w, s: 0)
        Path(self.run_.clips[0]["path"]).write_bytes(b"changed")
        self.assertEqual(self.verdict()[0], 2)

    def test_exactly_two_counters(self):
        self.populate(lambda a, w, s: 0)
        shutil.rmtree(self.root / "glance" / "c2")
        shutil.rmtree(self.root / "inspect" / "c2")
        self.assertEqual(self.verdict()[0], 2)


class TransientTest(VerdictBase):
    def test_transient_sums_per_arm_from_the_glance_answers(self):
        self.populate(lambda a, w, s: 0)
        for name, k in (("c1", 2), ("c2", 4)):
            self.run_.write_counter("glance", name, lambda c, k=k: {"transient": k if c["arm"] == "C" else 0})
        t = self.result()["tables"]["transient"]
        self.assertEqual(t["sum"]["C"], 30)
        self.assertEqual(t["sum"]["L"], 0)
        self.assertEqual(t["per_wish"]["C"]["s01"], 3)
        self.assertIn("transient", (self.root / "out" / "verdict.md").read_text())


class IncompleteTest(VerdictBase):
    def setUp(self):
        self.root = Path(tempfile.mkdtemp())
        self.run_ = Run(self.root)
        self.run_.add_clips()

    def finish(self, drops):
        for d in drops:
            self.run_.drop(*d)
        self.run_.build_key()
        self.populate(lambda a, w, s: 3 if a == "L" else 0)
        return self.result()

    def test_a_wish_missing_in_one_arm_is_reported_and_the_rest_run(self):
        r = self.finish([("Hd", "s05", 1)])
        self.assertEqual(r["incomplete_wishes"], [{"wish": "s05", "missing": ["Hd"]}])
        self.assertEqual(r["tables"]["M1"]["sum"]["L"], 27)
        self.assertNotIn("s05", r["tables"]["M1"]["per_wish"]["L"])
        c = r["registered"]["M1"]["comparisons"]["L>Hd"]
        self.assertEqual((c["direction"], c["gap"], c["meets"]), (9, 27, True))
        md = (self.root / "out" / "verdict.md").read_text()
        self.assertIn("Incomplete wishes", md)
        self.assertIn("s05", md)

    def test_a_missing_second_seed_clip_drops_the_wish_too(self):
        r = self.finish([("L", "s02", 2)])
        self.assertEqual(r["incomplete_wishes"], [{"wish": "s02", "missing": ["L (second seed)"]}])
        self.assertEqual(r["tables"]["M1"]["sum"]["L"], 27)

    def test_four_wishes_missing_means_seven_cannot_be_reached(self):
        r = self.finish([("C", w, 1) for w in ("s01", "s02", "s03", "s04")])
        self.assertEqual(len(r["incomplete_wishes"]), 4)
        c = r["registered"]["M1"]["comparisons"]["L>Hd"]
        self.assertEqual(c["direction"], 6)
        self.assertFalse(c["meets"])

    def test_complete_runs_report_no_incomplete_wishes(self):
        r = self.finish([])
        self.assertEqual(r["incomplete_wishes"], [])


class DescriptionTablesTest(VerdictBase):
    def test_camera_moved_and_whole_frame_altered_per_arm_and_counter(self):
        self.populate(lambda a, w, s: 0, extra=lambda c: {
            "camera": "moved" if c["arm"] == "C" and c["wish_id"] in WISHES[:3] else "still",
            "whole": 1 if c["arm"] == "N" and c["wish_id"] == "s01" else 0,
            "whole_asked": 1 if c["arm"] == "N" and c["wish_id"] in ("s01", "s02") else 0})
        r = self.result()
        self.assertEqual(r["camera_moved"]["C"], {"c1": 3, "c2": 3})
        self.assertEqual(r["camera_moved"]["L"], {"c1": 0, "c2": 0})
        w = r["whole_frame_altered"]["N"]["c1"]
        self.assertEqual(w, {"total": 2, "asked": 2, "unasked": 1})
        self.assertIn("camera", (self.root / "out" / "verdict.md").read_text().lower())


class AgreeCliTest(VerdictBase):
    def test_agree_summary_and_output(self):
        self.populate(lambda a, w, s: 2 if a == "L" else 0, c2=(lambda a, w, s: 1 if a == "L" else 0,) * 2)
        out = self.root / "ag.json"
        a = sorted(str(p) for p in (self.root / "inspect" / "c1").glob("batch-*.json"))
        b = sorted(str(p) for p in (self.root / "inspect" / "c2").glob("batch-*.json"))
        self.assertEqual(cli.main(["agree", "--a", *a, "--b", *b, "--out", str(out)]), 0)
        r = json.loads(out.read_text())
        self.assertEqual(r["codes"], len(self.run_.clips))
        n_l = sum(1 for c in self.run_.clips if c["arm"] == "L")
        self.assertAlmostEqual(r["M1"]["mean_diff"], n_l / len(self.run_.clips))
        self.assertAlmostEqual(r["M1"]["within_1"], 1.0)
        self.assertEqual(r["match"]["colour"], 1.0)
        self.assertEqual(r["transient"]["equal"], 1.0)
        self.assertEqual(r["rows"][0]["transient_diff"], 0)

    def test_agree_transient_differences(self):
        self.populate(lambda a, w, s: 0)
        self.run_.write_counter("glance", "c1", lambda c: {"transient": 2})
        self.run_.write_counter("glance", "c2", lambda c: {"transient": 1 if c["arm"] == "L" else 2})
        out = self.root / "ag.json"
        a = sorted(str(p) for p in (self.root / "glance" / "c1").glob("batch-*.json"))
        b = sorted(str(p) for p in (self.root / "glance" / "c2").glob("batch-*.json"))
        cli.main(["agree", "--a", *a, "--b", *b, "--out", str(out)])
        r = json.loads(out.read_text())["transient"]
        n_l = sum(1 for c in self.run_.clips if c["arm"] == "L")
        self.assertAlmostEqual(r["mean_diff"], n_l / len(self.run_.clips))
        self.assertEqual(r["within_1"], 1.0)


if __name__ == "__main__":
    unittest.main()

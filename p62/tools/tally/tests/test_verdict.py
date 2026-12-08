import json
import math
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
    def m1(self):
        return self.result()["registered"]["M1"]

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
        self.assertEqual(self.result()["registered"]["A1"]["reading"], "texture hides mistakes")

    def test_nothing_shown_reading(self):
        self.populate(lambda a, w, s: 0)
        self.assertEqual(self.result()["registered"]["A1"]["reading"], "not shown at ten wishes")

    def test_inspection_only_reading(self):
        self.populate(lambda a, w, s: 3 if a == "L" else 0, m2=lambda a, w, s: 0)
        self.assertIn("inspection only", self.result()["registered"]["A1"]["reading"])

    def test_an_arm_value_is_the_mean_of_its_two_seeds(self):
        # L on s01: 4 at the first seed, 0 at the second -> mean 2. Hd on s01: 1 and 2 -> 1.5.
        def m(a, w, s):
            if w != "s01":
                return 0
            return {"L": 4 if s != SECOND else 0, "Hd": 1 if s != SECOND else 2}.get(a, 0)
        self.populate(m)
        r = self.result()
        self.assertEqual(r["tables"]["M1"]["per_wish"]["L"]["s01"], {"first": 4, "second": 0, "mean": 2})
        self.assertEqual(r["tables"]["M1"]["per_wish"]["Hd"]["s01"]["mean"], 1.5)
        c = r["registered"]["M1"]["comparisons"]["L>Hd"]
        self.assertEqual((c["gap"], c["direction"]), (0.5, 1))

    def test_the_floor_is_the_largest_arm_seed_sum_over_root_two(self):
        # Hp is 3 then 0 on four wishes (signed and absolute 12); L and N are steady.
        self.populate(lambda a, w, s: 3 if (a == "Hp" and w in WISHES[:4] and s != SECOND) else 0)
        e = self.m1()
        self.assertAlmostEqual(e["floor"], 12 / math.sqrt(2))
        self.assertEqual(e["floor_arm"], "Hp")
        self.assertEqual(e["seed_sums"]["Hp"], {"signed": 12, "abs": 12})
        self.assertEqual(e["seed_sums"]["L"], {"signed": 0, "abs": 0})
        self.assertNotIn("signed_L_minus_Lp", e)

    def test_the_floor_takes_the_absolute_value_of_a_negative_sum(self):
        self.populate(lambda a, w, s: 2 if (a == "Hd" and w in WISHES[:3] and s == SECOND) else 0)
        e = self.m1()
        self.assertEqual(e["seed_sums"]["Hd"]["signed"], -6)
        self.assertAlmostEqual(e["floor"], 6 / math.sqrt(2))
        self.assertEqual(e["floor_arm"], "Hd")

    def test_the_absolute_floor_can_be_set_by_a_different_arm_than_the_signed_one(self):
        # C: signed 4, absolute 4. N: signed 0, absolute 10 (+1 on five wishes, -1 on five).
        def m(a, w, s):
            if a == "C":
                return 1 if (w in WISHES[:4] and s != SECOND) else 0
            if a == "N":
                up = w in WISHES[:5]
                return 1 if (s != SECOND) == up else 0
            return 0
        self.populate(m)
        e = self.m1()
        self.assertEqual(e["floor_arm"], "C")
        self.assertAlmostEqual(e["floor"], 4 / math.sqrt(2))
        self.assertAlmostEqual(e["floor_abs"], 10 / math.sqrt(2))

    def test_meets_under_the_signed_floor_but_not_the_absolute_one(self):
        # L is 1/0 on five wishes and 0/1 on five: signed seed sum 0, absolute 10. Means are 0.5, gap 5.
        self.populate(lambda a, w, s: 1 if (a == "L" and (s != SECOND) == (w in WISHES[:5])) else 0)
        e = self.m1()
        self.assertEqual(e["floor"], 0)
        self.assertAlmostEqual(e["floor_abs"], 10 / math.sqrt(2))
        c = e["comparisons"]["L>Hd"]
        self.assertEqual((c["gap"], c["direction"]), (5, 10))
        self.assertTrue(c["meets"])
        self.assertFalse(c["meets_under_floor_abs"])

    def test_the_gap_must_beat_the_root_two_floor(self):
        # L's seven wishes have mean 1, so the gap is 7. N sets the floor: 9/sqrt(2) = 6.36 lets it meet,
        # 10/sqrt(2) = 7.07 does not.
        lift = lambda a, w, s: 1 if (a == "L" and w in WISHES[:7]) else 0
        self.populate(lambda a, w, s: lift(a, w, s) + (3 if (a == "N" and w in WISHES[7:] and s != SECOND) else 0))
        c = self.m1()["comparisons"]["L>Hd"]
        self.assertEqual((c["gap"], c["direction"]), (7, 7))
        self.assertTrue(c["meets"])
        self.populate(lambda a, w, s: lift(a, w, s) + (2 if (a == "N" and w in WISHES[:5] and s != SECOND) else 0))
        c = self.m1()["comparisons"]["L>Hd"]
        self.assertFalse(c["meets"])

    def test_a_gap_equal_to_the_floor_does_not_meet(self):
        # Seven wishes +1, one wish -7, two ties: gap 0, floor 0, direction 7.
        def m(a, w, s):
            if a == "L":
                return 1 if w in WISHES[:7] else 0
            if a == "Hd":
                return 7 if w == "s08" else 0
            return 0
        self.populate(m)
        c = self.m1()["comparisons"]["L>Hd"]
        self.assertEqual((c["gap"], c["direction"], self.m1()["floor"]), (0, 7, 0))
        self.assertFalse(c["meets"])

    def test_direction_needs_seven_wishes_and_seven_is_enough(self):
        self.populate(lambda a, w, s: 3 if (a == "L" and w in WISHES[:7]) else 0)
        c = self.m1()["comparisons"]["L>Hd"]
        self.assertEqual((c["direction"], c["meets"]), (7, True))
        self.populate(lambda a, w, s: 30 if (a == "L" and w in WISHES[:6]) else 0)
        c = self.m1()["comparisons"]["L>Hd"]
        self.assertEqual((c["direction"], c["meets"]), (6, False))

    def test_a_tie_is_not_higher(self):
        self.populate(lambda a, w, s: 5 if (a in ("L", "Hd") and w in WISHES[:4]) else
                      (3 if (a == "L" and w in WISHES[4:10]) else 0))
        c = self.m1()["comparisons"]["L>Hd"]
        self.assertEqual(c["direction"], 6)
        self.assertFalse(c["meets"])

    def test_not_separable_uses_the_larger_arms_summed_means(self):
        # N is 2/0 on five wishes: floor 10/sqrt(2) = 7.07. L is zero; Hd decides the half-share.
        n = lambda a, w, s: 2 if (a == "N" and w in WISHES[:5] and s != SECOND) else 0
        self.populate(lambda a, w, s: n(a, w, s) + (2 if a == "Hd" else 0))
        self.assertFalse(self.m1()["comparisons"]["L>Hd"]["not_separable"])
        self.populate(lambda a, w, s: n(a, w, s) + (1 if a == "Hd" else 0))
        self.assertTrue(self.m1()["comparisons"]["L>Hd"]["not_separable"])
        self.assertIn("largest seed-to-seed |sum| over the five arms ÷ √2", (self.root / "out" / "verdict.md").read_text())

    def test_counter_dependent_when_the_three_views_disagree(self):
        self.populate(lambda a, w, s: 3 if a == "L" else 0, c2=(lambda a, w, s: 0, lambda a, w, s: 0))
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
        self.assertEqual((b["promoted_C"], b["promoted_N"]), (40, 0))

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
        self.assertEqual(r["subtables"]["absent"]["M1"]["per_wish"]["L"]["s06"]["mean"], 4)
        self.assertTrue((self.root / "out" / "verdict.md").read_text().startswith("#"))

    def test_the_hidden_share_is_on_the_summed_means(self):
        self.populate(lambda a, w, s: (4 if s != SECOND else 2) if a == "L" else 0,
                      m2=lambda a, w, s: 1 if a == "L" else 0)
        self.assertAlmostEqual(self.result()["hidden_share"]["L"], (30 - 10) / 30)

    def test_the_mean_of_two_counters_is_the_registered_value(self):
        self.populate(lambda a, w, s: 4 if a == "L" else 0, c2=(lambda a, w, s: 2 if a == "L" else 0,) * 2)
        self.assertEqual(self.result()["tables"]["M1"]["sum"]["L"], 30)

    def test_the_markdown_shows_first_second_and_mean_rows(self):
        self.populate(lambda a, w, s: 4 if a == "L" else 0)
        self.result()
        md = (self.root / "out" / "verdict.md").read_text()
        for row in ("| L first |", "| L second |", "| L mean |"):
            self.assertIn(row, md)

    def test_price_table_counts_both_seeds(self):
        self.populate(lambda a, w, s: 0)
        d = self.run_.write_price(lambda c: "yes" if (c["arm"] == "L" and c["wish_id"] in ABSENT) else "no")
        r = self.result(price=d)
        self.assertEqual(r["price"]["yes_per_arm"]["L"], 6)
        self.assertEqual(r["price"]["absent"]["yes_per_arm"]["L"], 6)
        self.assertEqual(r["price"]["other"]["yes_per_arm"]["L"], 0)
        self.assertEqual(r["price"]["per_wish"]["L"]["s06"], {"first": "yes", "second": "yes"})

    def test_price_counts_a_single_seed_answer(self):
        self.populate(lambda a, w, s: 0)
        d = self.run_.write_price(lambda c: "yes" if (c["arm"] == "C" and c["seed"] == SECOND) else "no")
        r = self.result(price=d)
        self.assertEqual(r["price"]["yes_per_arm"]["C"], 10)
        self.assertEqual(r["price"]["per_wish"]["C"]["s01"], {"first": "no", "second": "yes"})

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

    def test_two_clips_for_one_arm_wish_and_seed_are_refused(self):
        self.populate(lambda a, w, s: 0)
        dup = dict(self.run_.clips[0], id="dup-clip")
        self.run_.clips.append(dup)
        self.run_.clips_path.write_text(json.dumps({"version": 1, "clips": self.run_.clips}))
        self.run_.build_key()
        self.populate(lambda a, w, s: 0)
        self.assertEqual(self.verdict()[0], 2)

    def test_the_version_is_pinned(self):
        self.populate(lambda a, w, s: 0)
        self.assertEqual(self.result()["tool"]["version"], "1.5")


class TransientTest(VerdictBase):
    def test_transient_sums_per_arm_from_the_glance_answers(self):
        self.populate(lambda a, w, s: 0)
        for name, k in (("c1", 2), ("c2", 4)):
            self.run_.write_counter("glance", name, lambda c, k=k: {"transient": k if c["arm"] == "C" else 0})
        t = self.result()["tables"]["transient"]
        self.assertEqual(t["sum"]["C"], 30)
        self.assertEqual(t["sum"]["L"], 0)
        self.assertEqual(t["per_wish"]["C"]["s01"], {"first": 3, "second": 3, "mean": 3})
        self.assertIn("transient", (self.root / "out" / "verdict.md").read_text())


class IncompleteTest(VerdictBase):
    def setUp(self):
        self.root = Path(tempfile.mkdtemp())
        self.run_ = Run(self.root)
        self.run_.add_clips()

    def finish(self, drops, m=None):
        for d in drops:
            self.run_.drop(*d)
        self.run_.build_key()
        self.populate(m or (lambda a, w, s: 3 if a == "L" else 0))
        return self.result()

    def test_a_wish_missing_one_arm_at_the_first_seed_is_dropped_and_named(self):
        r = self.finish([("Hd", "s05", 1)])
        self.assertEqual(r["incomplete_wishes"], [{"wish": "s05", "missing": ["Hd (first seed)"]}])
        self.assertEqual(r["tables"]["M1"]["sum"]["L"], 27)
        self.assertNotIn("s05", r["tables"]["M1"]["per_wish"]["L"])
        self.assertNotIn("s05", r["price"]["per_wish"]["L"] if "price" in r else {})
        c = r["registered"]["M1"]["comparisons"]["L>Hd"]
        self.assertEqual((c["direction"], c["gap"], c["meets"]), (9, 27, True))
        md = (self.root / "out" / "verdict.md").read_text()
        self.assertIn("Incomplete wishes", md)
        self.assertIn("Hd (first seed)", md)

    def test_a_wish_missing_one_arm_at_the_second_seed_is_dropped_and_named(self):
        r = self.finish([("Hp", "s02", 2)])
        self.assertEqual(r["incomplete_wishes"], [{"wish": "s02", "missing": ["Hp (second seed)"]}])
        self.assertEqual(r["tables"]["M1"]["sum"]["L"], 27)
        for sub in r["subtables"].values():
            self.assertNotIn("s02", sub["M1"]["per_wish"]["L"])

    def test_a_dropped_wish_leaves_the_descriptive_counts_too(self):
        r = self.finish([("L", "s02", 2)], m=lambda a, w, s: 0)
        self.assertEqual(r["clips_per_arm"], {a: 18 for a in ARMS})

    def test_with_nine_wishes_seven_is_still_the_threshold(self):
        three = lambda a, w, s: 3 if (a == "L" and w in WISHES[:7]) else 0
        r = self.finish([("C", "s10", 1)], m=three)
        c = r["registered"]["M1"]["comparisons"]["L>Hd"]
        self.assertEqual((c["direction"], c["meets"]), (7, True))
        six = lambda a, w, s: 3 if (a == "L" and w in WISHES[:6]) else 0
        self.populate(six)
        c = self.result()["registered"]["M1"]["comparisons"]["L>Hd"]
        self.assertEqual((c["direction"], c["meets"]), (6, False))

    def test_four_wishes_missing_means_seven_cannot_be_reached(self):
        r = self.finish([("C", w, 1) for w in ("s01", "s02", "s03", "s04")])
        self.assertEqual(len(r["incomplete_wishes"]), 4)
        c = r["registered"]["M1"]["comparisons"]["L>Hd"]
        self.assertEqual(c["direction"], 6)
        self.assertFalse(c["meets"])

    def test_complete_runs_report_no_incomplete_wishes(self):
        self.assertEqual(self.finish([])["incomplete_wishes"], [])


class DescriptionTablesTest(VerdictBase):
    def test_camera_moved_and_whole_frame_altered_count_both_seeds(self):
        self.populate(lambda a, w, s: 0, extra=lambda c: {
            "camera": "moved" if c["arm"] == "C" and c["wish_id"] in WISHES[:3] else "still",
            "whole": 1 if c["arm"] == "N" and c["wish_id"] == "s01" else 0,
            "whole_asked": 1 if c["arm"] == "N" and c["wish_id"] in ("s01", "s02") else 0})
        r = self.result()
        self.assertEqual(r["camera_moved"]["C"], {"c1": 6, "c2": 6})
        self.assertEqual(r["camera_moved"]["L"], {"c1": 0, "c2": 0})
        self.assertEqual(r["whole_frame_altered"]["N"]["c1"], {"total": 4, "asked": 4, "unasked": 2})
        self.assertEqual(r["clips_per_arm"], {a: 20 for a in ARMS})
        md = (self.root / "out" / "verdict.md").read_text()
        self.assertIn("camera", md.lower())
        self.assertIn("of 20 clips", md)

    def test_categorical_tables_and_colour_count_both_seeds(self):
        self.populate(lambda a, w, s: 0, extra=lambda c: {
            "guides": "kept" if c["arm"] == "C" else "none", "colour": "part" if c["arm"] == "L" else "none"})
        r = self.result()
        self.assertEqual(r["guide_fate"]["C"], {"kept": 20})
        self.assertEqual(r["colour_clips_per_arm"]["L"], 20)
        self.assertEqual(r["grant_shown"]["N"], {"yes": 20})
        self.assertEqual(r["price_shown"]["N"], {"no": 20})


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


class ReverseTest(VerdictBase):
    def test_reverse_comparisons_are_computed_by_the_same_rule(self):
        # L is 0; Hd is 3 everywhere; Hp is 3 on six wishes. The floor is 0.
        self.populate(lambda a, w, s: 3 if (a == "Hd" or (a == "Hp" and w in WISHES[:6])) else 0)
        e = self.result()["registered"]["M1"]
        rev = e["reverse"]
        self.assertEqual(sorted(rev), ["Hd>L", "Hp>L"])
        self.assertEqual({k: rev["Hd>L"][k] for k in ("direction", "gap", "meets", "meets_under_floor_abs", "not_separable")},
                         {"direction": 10, "gap": 30, "meets": True, "meets_under_floor_abs": True, "not_separable": False})
        self.assertEqual((rev["Hp>L"]["direction"], rev["Hp>L"]["gap"], rev["Hp>L"]["meets"]), (6, 18, False))
        self.assertNotIn("Hd>L", e["comparisons"])
        self.assertNotIn("Hp>L", e["comparisons"])
        self.assertEqual(len(e["comparisons"]), 6)
        self.assertIn("reverse", self.result()["registered"]["M2"])

    def test_reverse_uses_the_registered_floor(self):
        # Hd beats L by 7 on seven wishes; N's seed sums set a floor of 10/sqrt(2) = 7.07, above the gap.
        self.populate(lambda a, w, s: (1 if (a == "Hd" and w in WISHES[:7]) else 0)
                      + (2 if (a == "N" and w in WISHES[:5] and s != SECOND) else 0))
        c = self.result()["registered"]["M1"]["reverse"]["Hd>L"]
        self.assertEqual((c["direction"], c["gap"], c["meets"]), (7, 7, False))

    def test_a_disagreement_on_a_reverse_comparison_is_not_counter_dependent(self):
        self.populate(lambda a, w, s: 3 if a == "Hd" else 0, c2=(lambda a, w, s: 0, lambda a, w, s: 0))
        r = self.result()
        self.assertTrue(r["by_counter"]["c1"]["M1"]["reverse"]["Hd>L"]["meets"])
        self.assertFalse(r["by_counter"]["c2"]["M1"]["reverse"]["Hd>L"]["meets"])
        self.assertFalse(r["counter_dependent"])
        self.assertEqual(r["counter_dependent_in"], [])

    def test_the_markdown_has_the_reverse_table(self):
        self.populate(lambda a, w, s: 3 if a == "Hd" else 0)
        self.result()
        md = (self.root / "out" / "verdict.md").read_text()
        self.assertEqual(md.count("Reverse direction (description; no hypothesis was registered this way)"), 2)
        self.assertIn("| Hd>L |", md)


class CameraStillTest(VerdictBase):
    def moved(self, c):
        # Both counters see L s02 moved at the first seed; only c1 sees Hd s05 moved at the second.
        if c["arm"] == "L" and c["wish_id"] == "s02" and c["seed"] != SECOND:
            return {"camera": "moved"}
        if c["arm"] == "Hd" and c["wish_id"] == "s05" and c["seed"] == SECOND:
            return {"camera": "moved"}
        return {}

    def build(self):
        def m1(a, w, s):
            return {"L": 3, "Hd": 1 if w in WISHES[:5] else 0, "Hp": 4 if w in WISHES[:3] else 0}.get(a, 0)

        def m2(a, w, s):
            return {"L": 2, "Hd": 2 if w in WISHES[:3] else 0, "Hp": 3 if w == "s01" else 1}.get(a, 0)
        self.populate(m1, m2, extra=self.moved)
        self.run_.write_counter("inspect", "c2", lambda c: {"added": m1(c["arm"], c["wish_id"], c["seed"]),
                                                           "camera": "moved" if (c["arm"], c["wish_id"], c["seed"]) == ("L", "s02", 1) else "still"})
        return self.result()

    def test_wishes_with_a_moved_camera_in_any_of_the_four_clips_are_excluded(self):
        r = self.build()["camera_still"]
        self.assertEqual(r["L>Hd"]["wishes"], ["s01", "s03", "s04", "s06", "s07", "s08", "s09", "s10"])
        self.assertEqual(r["L>Hd"]["n"], 8)
        self.assertEqual(r["L>Hp"]["wishes"], ["s01", "s03", "s04", "s05", "s06", "s07", "s08", "s09", "s10"])
        self.assertEqual(r["L>Hp"]["n"], 9)

    def test_direction_and_gap_are_over_the_subset_for_both_measures(self):
        r = self.build()["camera_still"]
        self.assertEqual(r["L>Hd"]["M1"], {"direction": 8, "gap": 21})
        self.assertEqual(r["L>Hd"]["M2"], {"direction": 6, "gap": 12})
        self.assertEqual(r["L>Hp"]["M1"], {"direction": 7, "gap": 19})
        self.assertEqual(r["L>Hp"]["M2"], {"direction": 8, "gap": 7})
        self.assertNotIn("meets", r["L>Hd"]["M1"])

    def test_the_decision_outputs_are_untouched_by_the_camera_subset(self):
        r = self.build()
        self.assertEqual(r["registered"]["M1"]["comparisons"]["L>Hd"]["direction"], 10)
        self.assertEqual(r["registered"]["M1"]["comparisons"]["L>Hd"]["gap"], 25)

    def test_an_empty_subset_reports_zeros(self):
        self.populate(lambda a, w, s: 3 if a == "L" else 0, extra=lambda c: {"camera": "moved"} if c["arm"] == "L" else {})
        r = self.result()["camera_still"]
        self.assertEqual(r["L>Hd"], {"wishes": [], "n": 0, "M1": {"direction": 0, "gap": 0}, "M2": {"direction": 0, "gap": 0}})
        self.assertEqual(r["L>Hp"]["n"], 0)

    def test_the_markdown_has_both_new_sections(self):
        self.build()
        md = (self.root / "out" / "verdict.md").read_text()
        self.assertIn("A1 and A2 on wishes where no clip of either arm moved the camera (description)", md)
        self.assertIn("| L>Hd | 8 |", md)


class CameraStillIncompleteTest(VerdictBase):
    def setUp(self):
        self.root = Path(tempfile.mkdtemp())
        self.run_ = Run(self.root)
        self.run_.add_clips()

    def test_a_dropped_wish_is_not_in_the_subset(self):
        self.run_.drop("Hd", "s03", 1)
        self.run_.build_key()
        self.populate(lambda a, w, s: 3 if a == "L" else 0)
        r = self.result()
        self.assertEqual(r["camera_still"]["L>Hd"]["wishes"], [w for w in WISHES if w != "s03"])
        self.assertEqual(r["camera_still"]["L>Hp"]["n"], 9)

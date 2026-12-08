import copy
import json
import tempfile
import unittest
from pathlib import Path

from tally import agree, cli, measures, schema
from tally.tests.helpers import clip_answer, event


def doc(clips, mode="inspect"):
    return {"mode": mode, "clips": clips, "unreadable": []}


class SchemaTest(unittest.TestCase):
    def test_good_documents_pass(self):
        self.assertEqual(schema.check_doc(doc([clip_answer("i-aaaa", added=2)])), [])
        self.assertEqual(schema.check_doc({"items": [{"code": "p-1", "reads": "yes", "cost": "", "confidence": "low"}],
                                           "unreadable": []}), [])

    def test_faults_name_the_code(self):
        bad = clip_answer("i-bbbb")
        bad["colour"] = "red"
        bad["promoted"] = -1
        bad["guide_cells"] = "nkdep"
        bad["events"] = [{"type": "moved", "what": "x", "cell": "D9", "asked": "maybe", "from_guide": "yes"}]
        faults = schema.check_doc(doc([bad]))
        text = "\n".join(faults)
        for needle in ("colour", "promoted", "guide_cells", "type", "cell", "asked"):
            self.assertIn(needle, text)
        self.assertTrue(all("i-bbbb" in f for f in faults))

    def test_promoted_must_be_a_whole_number_not_a_bool_or_float(self):
        for v in (True, 1.5, "2"):
            c = clip_answer("i-c")
            c["promoted"] = v
            self.assertTrue(schema.check_doc(doc([c])), v)

    def test_guide_cells_accepts_nine_letters_or_dash(self):
        for v in ("-", "nkdepnkdep"[:9], "nnnnnnnnn"):
            c = clip_answer("i-c")
            c["guide_cells"] = v
            self.assertEqual(schema.check_doc(doc([c])), [], v)

    def test_transient_is_required_and_a_whole_number(self):
        for v in (True, 1.5, -1, "2"):
            c = clip_answer("i-c")
            c["transient"] = v
            self.assertTrue(schema.check_doc(doc([c])), v)
        c = clip_answer("i-c")
        del c["transient"]
        self.assertIn("transient", "\n".join(schema.check_doc(doc([c]))))

    def test_duplicate_codes_and_wrong_shape_are_faults(self):
        self.assertTrue(schema.check_doc(doc([clip_answer("i-a"), clip_answer("i-a")])))
        self.assertTrue(schema.check_doc({"mode": "glance"}))
        self.assertTrue(schema.check_doc({"items": [{"code": "p", "reads": "maybe", "cost": "", "confidence": "low"}],
                                          "unreadable": []}))

    def test_cli_check_exits_1_on_a_fault(self):
        d = Path(tempfile.mkdtemp())
        (d / "ok.json").write_text(json.dumps(doc([clip_answer("i-a")])))
        (d / "bad.json").write_text(json.dumps(doc([{"code": "i-b"}])))
        self.assertEqual(cli.main(["check", str(d / "ok.json")]), 0)
        self.assertEqual(cli.main(["check", str(d / "ok.json"), str(d / "bad.json")]), 1)


class MeasuresTest(unittest.TestCase):
    def test_m1_m3_from_a_hand_made_answer(self):
        c = clip_answer("i-a", added=2, removed=1, altered=3, asked_extra=4)
        c["events"].append(event("altered", asked="yes"))
        self.assertEqual(measures.added_removed(c), 3)
        self.assertEqual(measures.altered(c), 3)

    def test_transient_count(self):
        self.assertEqual(measures.transient(clip_answer("a", transient=3)), 3)

    def test_colour_and_m4(self):
        self.assertTrue(measures.colour(clip_answer("a", colour="part")))
        self.assertTrue(measures.colour(clip_answer("a", colour="whole")))
        self.assertFalse(measures.colour(clip_answer("a", colour="asked")))
        self.assertEqual(measures.m4(clip_answer("a", guides="kept", promoted=2)), ("kept", 2))


class AlphaTest(unittest.TestCase):
    def test_hand_worked_case(self):
        # units (1,2) and (3,3): D_o = 2/4, D_e = 22/12, alpha = 1 - 0.5/(11/6) = 8/11
        self.assertAlmostEqual(agree.alpha_interval([(1, 2), (3, 3)]), 8 / 11)

    def test_perfect_and_undefined(self):
        self.assertAlmostEqual(agree.alpha_interval([(1, 1), (2, 2), (5, 5)]), 1.0)
        self.assertIsNone(agree.alpha_interval([(2, 2), (2, 2)]))

    def test_total_disagreement_is_negative_or_zero(self):
        self.assertLess(agree.alpha_interval([(0, 4), (4, 0), (0, 4), (4, 0)]), 0)


if __name__ == "__main__":
    unittest.main()

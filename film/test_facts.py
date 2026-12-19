import json
import pathlib
import re
import unittest

import edit
import facts

HERE = pathlib.Path(__file__).resolve().parent
W = facts.load_world()
F = facts.facts(W)


def edl_beats():
    return json.loads((HERE / "edl.json").read_text())["beats"]


class FactsTest(unittest.TestCase):
    def test_trunk_totals_match_the_page_finding(self):
        # "Seven wishes on the trunk: 6 prices still standing, billed 17 times." (docs/DESIGN.md)
        self.assertEqual((F["trunk"]["wishes"], F["trunk"]["standing"], F["trunk"]["billed"]), (7, 6, 17))

    def test_branch_inherited_totals_match_the_world(self):
        for b in W["branches"]:
            if b["from_node"]:
                got = facts.ledger_at(W, b["from_node"])
                inh = b["inherited"]
                self.assertEqual((got["wishes"], got["standing"], got["charge_wishes"]), (inh["wishes"], inh["standing"], inh["charge_wishes"]), b["id"])

    def test_the_bill_ticks_two_to_five_and_two_to_four(self):
        self.assertEqual((F["n002"]["wishes"], F["n007"]["wishes"]), (2, 6))
        self.assertEqual((F["n002"]["standing"], F["n007"]["standing"]), (2, 5))

    def test_price_moments(self):
        self.assertEqual([F[n]["price_at"] for n in ("n001", "n002", "n003", "n007", "n008")], [1, 2, 1, 1, 1])
        self.assertEqual(F["n008"]["contradicts"], "n001")

    def test_laws_are_the_four_titles(self):
        self.assertEqual(F["laws"], ["Witness", "Nearest", "One world, one ledger", "Shown"])

    def test_every_caption_is_in_the_script_and_resolves(self):
        script = (HERE / "script.md").read_text()
        edl = json.loads((HERE / "edl.json").read_text())
        for beat in edl["beats"]:
            for cap in beat.get("captions", []):
                text = cap["text"].format_map(F)  # raises on an unknown field
                self.assertIn(text, script, text)

    def test_end_card_credit_is_the_scripts(self):
        script = (HERE / "script.md").read_text()
        edl = json.loads((HERE / "edl.json").read_text())
        card = next(s for b in edl["beats"] for s in b["segments"] if s["kind"] == "card")
        self.assertIn(card["credit"], script)
        self.assertEqual(card["title"], "One Wish Dubplate")

    def test_finals_are_the_worlds(self):
        for b in edl_beats():
            for s in b["segments"]:
                if s.get("source") == "final":
                    for lane in ("wished", "billed"):
                        self.assertTrue(facts.final_path(W, s["node"], lane).exists(), s["node"])

    def test_description_figures_are_the_facts_and_it_stays_short(self):
        edl = json.loads((HERE / "edl.json").read_text())
        text = edit.describe(edl, W, F, 108)
        bill = F["n007"]  # the last billed split in the cut
        prose = text.split("\n\nRunning time")[0]
        self.assertEqual(re.findall(r"\d+", prose), [str(bill["wishes"]), str(bill["standing"])])
        for law in F["laws"]:
            self.assertIn(law, prose)
        card = next(s for b in edl["beats"] for s in b["segments"] if s["kind"] == "card")
        for line in (card["credit"], card["address"], "est-line-2", "CC BY 4.0"):
            self.assertIn(line, text)
        # the only link is the licence: nothing to the prototype's own host, which is public only at Gate G
        self.assertEqual(re.findall(r"https?://\S+?(?=\)|\s|$)", text), [edit.CC_BY])
        self.assertIn("cropped and animated", text)
        # 152, not 150: Aaron, 19 Dec 2026, so his signed-off wording stays beside the longer narration credit.
        self.assertLess(len(text.split()), 152)

    def test_description_md_is_what_edit_py_writes(self):
        edl = json.loads((HERE / "edl.json").read_text())
        self.assertEqual((HERE / "description.md").read_text(), edit.describe(edl, W, F, edl["beats"][-1]["end"]))


if __name__ == "__main__":
    unittest.main()

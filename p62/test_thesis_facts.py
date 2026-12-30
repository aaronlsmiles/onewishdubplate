"""Every number in p62/THESIS.md comes from p62/FINDINGS.md.

Built like P02's film/test_thesis_facts.py: each figure is a CLAIM, a pattern over the thesis's own sentence whose number groups
are held against a FINDINGS sentence (thesis_facts.SRC). Anything else that reads as a count must sit in a claim or a WHITELIST
context, so a new number in the thesis fails until it is sourced on purpose.

Run from the repo root: python3 -m unittest p62/test_thesis_facts.py
"""
import pathlib
import re
import sys
import unittest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import thesis_facts as tf  # noqa: E402

THESIS = (tf.HERE / "THESIS.md").read_text()
ROOT = tf.HERE.parent
g = tf.g

# (label, pattern over THESIS.md, {group: name in thesis_facts.SRC})
CLAIMS = [
    ("the answer", rf"\*\*not shown at {g('n')} wishes\*\*", {"n": "verdict_wishes"}),
    ("five looks", rf"So I made the same yard {g('n')} ways\.", {"n": "frames"}),
    ("the guide strokes", rf"the drawing over {g('n')} pale blue construction strokes", {"n": "strokes"}),
    ("the run", rf"{g('w')} wishes, each asked {g('once')} in words, were rendered by Runway's Gen-4\.5 from every first frame at {g('s')} seeds: {g('c')} clips\.",
     {"w": "wishes_word", "once": "asked_once", "s": "seeds", "c": "clips"}),
    ("the counters", rf"{g('n')} blind counters, Claude Opus", {"n": "counters"}),
    ("the rule", rf"higher on at least {g('k')} of the {g('n')} wishes and the summed gap", {"k": "rule_k", "n": "rule_n"}),
    ("the floor", rf"the swing between {g('n')} seeds of the same look", {"n": "floor_seeds"}),
    ("nothing reached the rule", rf"No comparison in the test's tables reached {g('k')} of {g('n')} wishes in either direction; the highest was {g('h')}\.",
     {"k": "reached_k", "n": "reached_n", "h": "highest"}),
    ("the painted look's seeds", rf"first-seed clips summed to {g('a')} unasked changes, and its second-seed clips to {g('b')}\.",
     {"a": "hd_seed1", "b": "hd_seed2"}),
    ("the swing", rf"moved the count by {g('n')}\.", {"n": "hd_swing"}),
    ("the largest gap", rf"No two looks the test compared were more than {g('n')} apart\.", {"n": "largest_gap"}),
    ("small counts", rf"the looks average {g('lo')} to {g('hi')} unasked changes a clip", {"lo": "arm_low", "hi": "arm_high"}),
    ("the simulation", rf"when every look averages {g('n')} a clip", {"n": "sim_arm_mean"}),
    ("two clips a cell", rf"{g('n')} clips a cell could not see past the dice", {"n": "cells"}),
    ("counter agreement", rf"gave the same count on {g('a')} clips in {g('b')}\.", {"a": "same_m1", "b": "same_m1_of"}),
    ("Aaron's sample", rf"When I counted {g('n')} of the clips myself, blind to the look, and leaving the blue strokes aside, I found {g('a')} unasked changes on inspection where they found {g('c')}\.",
     {"n": "sample_clips", "a": "aaron_m1", "c": "counters_m1_no_blue"}),
    ("the sample's limit", rf"{g('n')} clips can't say who is right", {"n": "sample_words"}),
    ("the glance gap", rf"more unasked changes than the line drawing, {g('a')} against {g('b')}\.", {"a": "m2_hd", "b": "m2_l"}),
    ("one separable", rf"It is the {g('n')} separable comparison", {"n": "one_separable"}),
    ("the strokes", rf"The construction strokes were kept in {g('k')} of {g('n')} clips; the scrambled ones were erased in {g('e')}\.",
     {"k": "kept_c", "n": "m4_of", "e": "erased_n"}),
    ("same fate", rf"same fate on {g('a')} of the {g('b')} clips", {"a": "fate_same", "b": "fate_of"}),
    ("line drift", rf"drifted less than the bare drawing on all {g('n')} wishes", {"n": "m5_of"}),
    ("line drift, scrambled", rf"over scrambled strokes also drifted less, on {g('k')} of {g('n')} \(mean drift {g('l')} bare, {g('c')} guides, {g('s')} scrambled, in pixels\)\.",
     {"k": "m5_n_below_l", "n": "m5_of", "l": "m5_l", "c": "m5_c", "s": "m5_n"}),
    ("the limits", rf"{g('sc')} scene, {g('mo')} model, {g('w')} wishes and {g('c')} clips a cell",
     {"sc": "limit_scene", "mo": "limit_model", "w": "limit_wishes", "c": "cells"}),
    ("the photographic look", rf"in {g('a')} of {g('n')} clips, so its low counts", {"a": "hp_grant", "n": "hp_grant_of"}),
]

# Words, not figures. Each must match at least once; every number inside a match is allowed.
WHITELIST = [
    (r"One Wish Dubplate", "the project's name"),
    (r"Gen-4\.5", "the model's name"),
    (r"Claude Opus 5\.5 and Claude Fable 5\.2", "the counters' names"),
    (r"asks one question", "rhetoric"),
    (r"inside one ink drawing", "P02's one drawing (its own thesis: 'There is one drawing')"),
    (r"(?:from every|its|from the) first frame", "the clip's start, not a count"),
    (r"its first-seed clips|its second-seed clips", "which seed, not a count; the sums are held by the painted look's claim"),
    (r"One look is above another", "'one' is a pronoun"),
    (r"two styles, two prompts or two engines, one clip each", "a hypothetical side-by-side, not a figure"),
    (r"The two counters gave the same", "the two counters, held by the 'counters' claim"),
    (r"about a third of runs", "FINDINGS §11's words; held by test_the_third_is_findings"),
    (r"tell two looks apart|No two looks the test compared", "any pair of looks, not a count"),
    (r"The painted look's first-seed clips", "which seed, not a count"),
    (r"the blue strokes went two ways", "kept and erased, the two ways the next sentence names"),
    (r"Two descriptions came out", "the two paragraphs that follow; FINDINGS §4 and §5 are labelled description"),
    (r"First, roll twice", "the order of the suggestions; 'roll twice' is the advice"),
    (r"Second, the next test", "the order of the suggestions"),
    (r"Third, the guides", "the order of the suggestions"),
]


def sourced_spans():
    spans = []
    for _label, pattern, groups in CLAIMS:
        for m in re.finditer(pattern, THESIS):
            spans += [m.span(name) for name in groups]
    for pattern, _why in WHITELIST:
        spans += [m.span() for m in re.finditer(pattern, THESIS)]
    return spans


def context(m, width=45):
    return THESIS[max(0, m.start() - width): m.end() + width].replace("\n", " ")


class ThesisFiguresTest(unittest.TestCase):
    def test_every_source_is_one_findings_sentence(self):
        for name in tf.SRC:
            with self.subTest(name):
                tf.fact(name)

    def test_every_claim_is_found_once_in_the_thesis(self):
        for label, pattern, _groups in CLAIMS:
            with self.subTest(label):
                found = re.findall(pattern, THESIS)
                self.assertEqual(len(found), 1, f"claim '{label}' matches {len(found)} times in THESIS.md (wanted 1): {pattern}")

    def test_every_figure_is_what_findings_says(self):
        for label, pattern, groups in CLAIMS:
            m = re.search(pattern, THESIS)
            if not m:
                continue  # reported by test_every_claim_is_found_once_in_the_thesis
            for group, name in groups.items():
                with self.subTest(f"{label}: {group}"):
                    token = m.group(group)
                    self.assertEqual(tf.to_number(token), tf.fact(name), f"THESIS.md says {token!r} for '{label}'; FINDINGS ({name}) says {tf.fact(name)}")

    def test_no_number_is_unsourced(self):
        ok = sourced_spans()
        loose = [m for m in tf.NUMBER.finditer(THESIS) if not any(a <= m.start() and m.end() <= b for a, b in ok)]
        self.assertEqual([], [f"{m.group(0)!r} has no source, in: ...{context(m)}..." for m in loose],
                         "map the number in CLAIMS against FINDINGS or, if it is a word and not a figure, list its context in WHITELIST")

    def test_the_whitelist_has_no_stale_entries(self):
        for pattern, why in WHITELIST:
            with self.subTest(pattern):
                self.assertTrue(re.search(pattern, THESIS), f"whitelisted context no longer in THESIS.md ({why}): {pattern}")

    def test_the_third_is_findings(self):
        self.assertIn("puts \"not separable\" at about a third of runs (0.339)", tf.FINDINGS)

    def test_all_ten_wishes_means_ten_of_ten(self):
        # "on all 10 wishes": FINDINGS §7 says C is lower than L on 10 of 10
        self.assertEqual(tf.fact("m5_c_below_l"), tf.fact("m5_of"))

    def test_the_blue_strokes_come_off_the_counters(self):
        self.assertEqual(tf.fact("counters_m1") - tf.fact("counters_m1_blue"), tf.fact("counters_m1_no_blue"))

    def test_the_swing_is_the_seed_difference(self):
        self.assertEqual(tf.fact("hd_seed1") - tf.fact("hd_seed2"), tf.fact("hd_swing"))
        self.assertGreater(tf.fact("hd_swing"), tf.fact("largest_gap"))

    def test_the_verdict_words(self):
        # The null is told as registered: "not shown at ten wishes", and "no difference" only as what it is not.
        self.assertIn('"Does not meet" means "not shown at ten wishes", never "no difference".', tf.FINDINGS)
        self.assertIn('That is not "no difference".', THESIS)
        for word in ("significant", "proves", "no effect"):
            self.assertNotIn(word, THESIS.lower())

    def test_the_page_link_is_the_page(self):
        self.assertIn(tf.PAGE_URL, THESIS)
        slug = tf.PAGE_URL.rsplit("/", 1)[1]
        self.assertTrue((ROOT / "web" / "src" / "pages" / f"{slug}.astro").exists())


if __name__ == "__main__":
    unittest.main()

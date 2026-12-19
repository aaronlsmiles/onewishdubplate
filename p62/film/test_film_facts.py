"""Every figure the P62 film says is FINDINGS' (p62/film/vo-lines.json; the captions are the same lines).

Same method as p62/test_thesis_facts.py: a claim is a pattern over one line, its number groups held against a FINDINGS
sentence through p62/thesis_facts.py; any other number word must sit in a WHITELIST context.

Run from the repo root: python3 -m unittest p62/film/test_film_facts.py
"""
import json
import pathlib
import re
import sys
import unittest

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
import thesis_facts as tf  # noqa: E402

LINES = {x["id"]: x["say"] for x in json.loads((HERE / "vo-lines.json").read_text())}
DIGITS = {w: str(i) for i, w in enumerate("zero one two three four five six seven eight nine".split())}


def spoken(token):
    """'four point seven five' -> 4.75 (the voice reads what it is given), 'a hundred' -> 100, else a number word."""
    t = token.lower()
    if " point " in t:
        whole, frac = t.split(" point ")
        return float(f"{tf.to_number(whole)}." + "".join(DIGITS[w] for w in frac.split()))
    if t == "a hundred":
        return 100
    return tf.to_number(t)


DIGIT = "(?:" + "|".join(DIGITS) + ")"


def g(name):
    return rf"(?P<{name}>[A-Za-z]+(?: point(?: {DIGIT})+)?|a hundred)"


# (line id, pattern over the line, {group: name in thesis_facts.SRC})
CLAIMS = [
    ("b03", rf"the same railway yard {g('f')} ways\. {g('w')} wishes from each, every one rendered {g('s')}: {g('c')} clips\.",
     {"f": "frames", "w": "wishes_word", "s": "seeds", "c": "clips"}),
    ("b04", rf"^{g('k')} Claude models counted every change nobody asked for", {"k": "counters"}),
    ("b06", rf"not shown at {g('w')} wishes\.", {"w": "verdict_wishes"}),
    ("b07", rf"The painted look's {g('s')} rolls differed by {g('d')} unasked changes\. No two looks it compared were more than {g('gap')} apart\.",
     {"s": "seeds", "d": "hd_swing", "gap": "largest_gap"}),
    ("b09", rf"wiped the same lines, jumbled, from {g('e')} of {g('n')}\.", {"e": "erased_n", "n": "m4_of"}),
]

WHITELIST = [
    ("b03", r"every one rendered", "'one' is a pronoun"),
    ("b07", r"No two looks it compared", "any pair of looks, not a count"),
    ("b09", r"One thing did show", "'one' is a pronoun"),
    ("b10", r"a gap between two clips", "a hypothetical pair, not a figure"),
    ("b10", r"roll the dice twice", "the advice, not a count"),
]

NUMBER = re.compile(r"\b(?:a hundred|(?:" + "|".join(sorted(tf.WORDS, key=len, reverse=True)) + r")(?: point(?: " + DIGIT + r")+)?|\d+(?:\.\d+)?)\b", re.I)


class FilmFiguresTest(unittest.TestCase):
    def test_every_claim_matches_its_line_once(self):
        for line, pattern, _groups in CLAIMS:
            with self.subTest(line):
                self.assertEqual(len(re.findall(pattern, LINES[line])), 1, f"{line}: {pattern}")

    def test_every_figure_is_what_findings_says(self):
        for line, pattern, groups in CLAIMS:
            m = re.search(pattern, LINES[line])
            if not m:
                continue
            for group, name in groups.items():
                with self.subTest(f"{line}: {group}"):
                    self.assertEqual(spoken(m.group(group)), tf.fact(name), f"{line} says {m.group(group)!r}; FINDINGS ({name}) says {tf.fact(name)}")

    def test_no_spoken_number_is_unsourced(self):
        loose = []
        for line, say in LINES.items():
            ok = []
            for cl, pattern, groups in CLAIMS:
                if cl == line:
                    ok += [m.span(n) for m in re.finditer(pattern, say) for n in groups]
            for wl, pattern, _why in WHITELIST:
                if wl == line:
                    ok += [m.span() for m in re.finditer(pattern, say)]
            loose += [f"{line}: {m.group(0)!r}" for m in NUMBER.finditer(say) if not any(a <= m.start() and m.end() <= b for a, b in ok)]
        self.assertEqual([], loose)

    def test_the_whitelist_has_no_stale_entries(self):
        for line, pattern, why in WHITELIST:
            with self.subTest(pattern):
                self.assertTrue(re.search(pattern, LINES[line]), why)

    def test_nearly_every_clip_is_most_of_twenty(self):
        # b09 "kept pale blue guide lines in nearly every clip": FINDINGS §5 M4, C kept 18.5 of 20 (the page's own words)
        self.assertIn("in nearly every clip", LINES["b09"])
        self.assertGreaterEqual(tf.fact("kept_c") / tf.fact("m4_of"), 0.9)

    def test_the_null_is_said_as_registered(self):
        self.assertIn("not shown at ten wishes", LINES["b06"])
        self.assertIn("That isn't no difference.", LINES["b06"])


if __name__ == "__main__":
    unittest.main()

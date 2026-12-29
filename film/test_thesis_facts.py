"""Every number in THESIS.md comes from the data (task 9.2).

Each figure is a CLAIM: a pattern over the thesis's own sentence, with the number groups held against a value computed in
facts.py (world/world.json, the Gates table in STATUS.md, runs/runway-calls.jsonl). A claim anchored to its sentence is
stronger than a set of numbers: "7" is both the trunk's wishes and the blind rater's first read, and a changed digit that
happens to equal another mapped one must still fail.

Everything else that reads as a count (numerals; the number words one..twenty, the tens, hundred, thousand, million; once, twice;
the ordinals first..tenth; half) must sit inside a claim group or a WHITELIST context, so a NEW number in the essay fails
until it is mapped or whitelisted on purpose. Numbers inside a quoted wish are part of the wish's text and are allowed when
the quote is a node's wish.text (every quoted span must be a wish or a lane label).

Stdlib unittest, no ffmpeg. Also holds the few cross-checks that tie the replay page to the same data (PageTest).
"""
import json
import pathlib
import re
import unittest

import facts

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parent
THESIS = (ROOT / "THESIS.md").read_text()
W = facts.load_world()
F = facts.facts(W)
C = facts.counts(W)
CR = facts.credits(W)
LOG = facts.spend_log()
G = facts.gates()
KILL = facts.kill_rule()
TRUNK = F["trunk"]

# The rounds of Gate P that counted, in order: round 1b ("P"), then round 2 ("P (last)"). "P (1st sitting)" was voided.
SCORED_P = [k for k, r in G.items() if k.startswith("P") and "author" in r]
# The dated P62 addendum at the end of "What it suggests" is held against P62's FINDINGS, through p62/thesis_facts.py.
import sys  # noqa: E402
sys.path.insert(0, str(ROOT / "p62"))
import thesis_facts as p62  # noqa: E402


def p62f(name):
    return (p62.fact(name), f"p62/FINDINGS.md ({name})")


BILL_TS = (ROOT / "web" / "src" / "lib" / "bill.ts").read_text()
LANE_CAPTIONS = set(re.search(r"LANE_CAPTION[^=]*=\s*\{\s*wished:\s*'([^']+)',\s*billed:\s*'([^']+)'", BILL_TS).groups())
WISH_TEXTS = {n["wish"]["text"] for n in W["nodes"]}

# What the scanner counts as a number.
WORDS = {w: i for i, w in enumerate("zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty".split())}
WORDS.update(thirty=30, forty=40, fifty=50, sixty=60, seventy=70, eighty=80, ninety=90, hundred=100, thousand=1000, million=10**6)
WORDS.update(once=1, twice=2, thrice=3, half=0.5)
WORDS.update({w: i + 1 for i, w in enumerate("first second third fourth fifth sixth seventh eighth ninth tenth".split())})
NUMBER = re.compile(r"(?<![\w.])(?:\d+(?:,\d{3})*(?:\.\d+)?|" + "|".join(sorted(WORDS, key=len, reverse=True)) + r")(?!\w)", re.I)
QUOTE = re.compile(r'"([^"\n]+)"')


def to_number(token):
    t = token.lower()
    if t in WORDS:
        return WORDS[t]
    return float(t.replace(",", "")) if "." in t else int(t.replace(",", ""))


def g(name):
    return rf"(?P<{name}>[\w,]+)"


# (label, pattern over THESIS.md, {group: (value from the data, where it comes from)})
CLAIMS = [
    ("the world", rf"The world holds {g('wishes')} wishes: {g('seed')} I approved, and {g('visitor')} I made in the room",
     {"wishes": (C["wishes"], "len(world nodes)"),
      "seed": (C["seed"], 'nodes with source "seed"'),
      "visitor": (C["visitor"], 'nodes with source "visitor"')}),
    ("laws, in the intro", rf"reads it against {g('n')} short laws",
     {"n": (len(F["laws"]), "facts.laws() (laws.md)")}),
    ("laws, listed", rf"There are {g('n')}: ",
     {"n": (len(F["laws"]), "facts.laws() (laws.md)")}),
    ("blank payer", rf"{g('blank')} of the {g('of')} wishes left it blank",
     {"blank": (C["blank"], 'nodes with arbiter.fields.paid_by == "nearest"'),
      "of": (C["wishes"], "len(world nodes)")}),
    ("the trunk", rf"holds {g('wishes')} wishes and {g('standing')} prices still standing, billed {g('billed')} times in all",
     {"wishes": (TRUNK["wishes"], 'facts()["trunk"]["wishes"]'),
      "standing": (TRUNK["standing"], 'facts()["trunk"]["standing"]'),
      "billed": (TRUNK["billed"], 'facts()["trunk"]["billed"]')}),
    ("forks", rf"{g('forks')} of the {g('of')} wishes did this",
     {"forks": (C["forks"], 'nodes with arbiter.verdict == "fork"'),
      "of": (C["wishes"], "len(world nodes)")}),
    ("two lanes", rf"The {g('n')} lanes are the other half",
     {"n": (C["lanes_per_wish"], "lanes on every node")}),
    ("twice", rf"renders the wish {g('n')} from the same frame",
     {"n": (C["lanes_per_wish"], "lanes on every node")}),
    ("Gate P, round 1b (author)", rf"I read {g('author')} of {g('of')} pairs as a price of their wish",
     {"author": (G["P"]["author"][0], "STATUS Gates, row P: author"),
      "of": (G["P"]["author"][1], "STATUS Gates, row P: author, out of")}),
    ("Gate P, round 2 (author) and the blind rater", rf"and I read {g('author')} of {g('of')}\. A blind second rater, another Claude model, read {g('r1')} the {g('o1')} time and {g('r2')} the {g('o2')},",
     {"author": (G["P (last)"]["author"][0], "STATUS Gates, row P (last): author"),
      "of": (G["P (last)"]["author"][1], "STATUS Gates, row P (last): author, out of"),
      "r1": (G["P"]["rater"][0], "STATUS Gates, row P: blind Claude rater"),
      "o1": (SCORED_P.index("P") + 1, "P's place among the rounds that counted"),
      "r2": (G["P (last)"]["rater"][0], "STATUS Gates, row P (last): blind Claude rater"),
      "o2": (SCORED_P.index("P (last)") + 1, "P (last)'s place among the rounds that counted")}),
    ("render credits", rf"The world records {g('total')} render credits",
     {"total": (CR["total"], "sum of lanes.*.probe.credits + lanes.*.final.credits (= the spend log)")}),
    ("credits, probes and finals", rf"took {g('probe')} of them; the final clips took {g('final')}\.",
     {"probe": (CR["probe"], "sum of lanes.*.probe.credits (= the spend log)"),
      "final": (CR["final"], "sum of lanes.*.final.credits (= the spend log)")}),
    ("the clips kept", rf"The world keeps {g('clips')} clips, {g('per')} per wish: about {g('each')} credits for each",
     {"clips": (C["clips"], "lanes with a final"),
      "per": (C["clips_per_wish"], "lanes with a final, on every node"),
      "each": (round(CR["total"] / C["clips"]), "round(total credits / clips)")}),
    ("P62 addendum: the run", rf"this essay's {g('w')} wishes, rendered from {g('f')} first frames at {g('s')} seeds: {g('c')} clips, each counted by {g('k')} blind counters",
     {"w": p62f("wishes_word"), "f": p62f("frames"), "s": p62f("seeds"), "c": p62f("clips"), "k": p62f("counters")}),
    ("P62 addendum: the answer", rf"The answer is not shown at {g('w')} wishes", {"w": p62f("verdict_wishes")}),
    ("P62 addendum: the swing", rf"the painted look's count changed by {g('d')} between its {g('s')} seeds, and no two looks the test compared were more than (?P<gap>\d+(?:\.\d+)?) apart",
     {"d": p62f("hd_swing"), "s": p62f("seeds"), "gap": p62f("largest_gap")}),
]

# Words, not figures: contexts whose counts are rhetoric or names. Each must match at least once (no stale entries); every number
# inside the match is allowed. Anything not here and not in a claim fails test_no_number_is_unsourced.
WHITELIST = [
    (r"One Wish Dubplate", "the project's name"),
    (r"The limits come first", "'first' is the essay's order, not a count"),
    (r"There is one drawing, one witness and one video model", "the limits of the test, as words"),
    (r"once as if it were free, and once as it was paid for", "the two lanes, as prose; their count is held by the 'twice' claim"),
    (r"The trunk, the first world", "the trunk is the world's first branch (test_the_trunk_is_the_first_world)"),
    (r"an earlier one starts a new world", "'one' is a pronoun"),
    (r"The two lanes are the other half", "'half' is rhetoric; 'two' is held by the 'two lanes' claim"),
    (r"marks the second the bill arrives", "'second' is the unit of time"),
    (r"still there three scenes later", "rhetoric: 'three scenes later' is not a figure"),
    (r"In the first test that counted", "the first round that counted (test_the_first_sitting_was_voided)"),
    (r"again in the final clip, the price landed on the trains", "no count: Gate P's last round and the shipped n002 (test_the_carriage_is_status)"),
    (r"A blind second rater", "a second rater, another model; not a count"),
    (r"for each one kept", "'one' is a pronoun"),
    (r"Three things would test the idea harder", "rhetoric: 'three things' (the list that follows is two, then a third)"),
    (r"a second witness to argue with the first", "future work, as words"),
    (r"The third is a video model that takes a first and a last frame", "future work, as words"),
    (r"\*\*Added 19 December 2026\.\*\*", "the addendum's date"),
    (r"no two looks the test compared", "any pair of looks, not a count"),
    (r"from five first frames", "'first' is the clip's start; 'five' is held by the P62 addendum's run claim"),
]


def sourced_spans():
    spans = []
    for _label, pattern, groups in CLAIMS:
        for m in re.finditer(pattern, THESIS):
            spans += [m.span(name) for name in groups]
    for pattern, _why in WHITELIST:
        spans += [m.span() for m in re.finditer(pattern, THESIS)]
    for m in QUOTE.finditer(THESIS):
        if m.group(1) in WISH_TEXTS | LANE_CAPTIONS:
            spans.append(m.span())  # a quoted wish: its digits and number words are the wish's text
    for title in F["laws"]:
        spans += [m.span() for m in re.finditer(re.escape(title), THESIS)]  # "One world, one ledger" is law 3's title
    return spans


def context(m, width=45):
    return THESIS[max(0, m.start() - width): m.end() + width].replace("\n", " ")


class ThesisFiguresTest(unittest.TestCase):
    def test_every_claim_is_found_once_in_the_thesis(self):
        for label, pattern, _groups in CLAIMS:
            with self.subTest(label):
                found = re.findall(pattern, THESIS)
                self.assertEqual(len(found), 1, f"claim '{label}' matches {len(found)} times in THESIS.md (wanted 1); if the sentence was reworded, update the pattern: {pattern}")

    def test_every_figure_is_what_the_data_says(self):
        for label, pattern, groups in CLAIMS:
            m = re.search(pattern, THESIS)
            if not m:
                continue  # test_every_claim_is_found_once_in_the_thesis reports it
            for name, (expected, source) in groups.items():
                with self.subTest(f"{label}: {name}"):
                    token = m.group(name)
                    try:
                        got = to_number(token)
                    except ValueError:
                        self.fail(f"THESIS.md has {token!r} for '{label}' ({name}), which is not a number")
                    self.assertEqual(got, expected, f"THESIS.md says {token!r} for '{label}' ({name}); {source} gives {expected}")

    def test_no_number_is_unsourced(self):
        ok = sourced_spans()
        loose = [m for m in NUMBER.finditer(THESIS) if not any(a <= m.start() and m.end() <= b for a, b in ok)]
        self.assertEqual([], [f"{m.group(0)!r} has no source, in: ...{context(m)}..." for m in loose],
                         "map the number in CLAIMS (against the data) or, if it is a word and not a figure, list its context in WHITELIST")

    def test_the_whitelist_has_no_stale_entries(self):
        for pattern, why in WHITELIST:
            with self.subTest(pattern):
                self.assertTrue(re.search(pattern, THESIS), f"whitelisted context no longer in THESIS.md ({why}): {pattern}")

    def test_every_quote_is_a_wish_or_a_lane_label(self):
        for m in QUOTE.finditer(THESIS):
            with self.subTest(m.group(1)):
                self.assertIn(m.group(1), WISH_TEXTS | LANE_CAPTIONS, "a quoted wish must be a node's wish.text (a quoted label, a lane caption)")

    def test_the_laws_listed_are_laws_md(self):
        titles = F["laws"]
        self.assertIn(", ".join(titles[:-1]) + ", and " + titles[-1], THESIS)

    def test_the_credits_are_the_spend_log(self):
        self.assertEqual(CR, LOG, "world.json's credits differ from runs/runway-calls.jsonl (render: calls)")
        self.assertEqual(CR["total"], CR["probe"] + CR["final"])
        self.assertEqual((CR["probe"], CR["final"], CR["total"], C["clips"]), (1620, 1440, 3060, 22))

    def test_the_clips_are_two_per_wish(self):
        self.assertEqual(C["clips"], C["wishes"] * C["clips_per_wish"])

    def test_the_kill_rule_fired_once_and_the_last_round_passed(self):
        threshold, out_of = KILL
        first, last = G["P"], G["P (last)"]
        self.assertIn("Kill rule fires: first strike", first["result"])
        self.assertLess(first["author"][0], threshold)
        self.assertEqual((first["author"][1], last["author"][1]), (out_of, out_of))
        self.assertIn("Passes", last["result"])
        self.assertGreaterEqual(last["author"][0], threshold)
        self.assertGreaterEqual(last["rater"][0], threshold)  # "so the test passed, but not by much"
        self.assertNotIn("Kill rule fires", last["result"])

    def test_the_first_sitting_was_voided(self):
        # "In the first test that counted": the earlier sitting is voided in STATUS, not a strike
        self.assertIn("voided", G["P (1st sitting)"]["result"])
        self.assertEqual(SCORED_P, ["P", "P (last)"])

    def test_the_carriage_is_status(self):
        # "In a test ... the price landed on the trains instead of the buildings the wish had named": Gate P (last), n002
        self.assertIn("carriage, not the buildings", G["P (last)"]["result"])
        self.assertEqual(facts.node(W, "n002")["arbiter"]["fields"]["paid_by"], "the buildings")

    def test_the_p62_addendum_ends_the_essay_and_links_the_page(self):
        start = THESIS.index("**Added 19 December 2026.**")
        self.assertLess(THESIS.rindex("## "), start, "the addendum sits at the end of the last section, What it suggests")
        self.assertEqual(THESIS.rindex("## "), THESIS.index("## What it suggests"))
        self.assertIn(p62.PAGE_URL, THESIS[start:])
        self.assertTrue((ROOT / "p62" / "THESIS.md").exists())

    def test_the_trunk_is_the_first_world(self):
        first = W["branches"][0]
        self.assertEqual((first["id"], first["from_node"]), ("trunk", None))


class PageTest(unittest.TestCase):
    """The replay page's figures: ledgerAt/ledger() on web/src/data/world.json, held by web/test/*.test.ts and web/e2e/*.spec.ts.
    What is left for Python is that the page reads the film's and the thesis's world, and the one figure the web tests type in."""

    def test_the_page_reads_the_same_world(self):
        page = json.loads((ROOT / "web" / "src" / "data" / "world.json").read_text())
        self.assertEqual(page, W, "web/src/data/world.json is not world/world.json: run `npm run world -w web` and rebuild")

    def test_the_plain_words_gate_f_no_is_status(self):
        # web/test/plainwords.test.ts types in GATE_F_NO = 1 ("the data holds no gate marks"); STATUS's Gate F headline is 9 of 10
        marks, out_of = G["F (judged)"]["gate_f"]
        no = out_of - marks
        copy = (ROOT / "docs" / "plain-words-copy.md").read_text()
        self.assertIn(f"In {no} wish out of {out_of}, ", copy)
        typed = re.search(r"const GATE_F_NO = (\d+);", (ROOT / "web" / "test" / "plainwords.test.ts").read_text())
        self.assertEqual(int(typed.group(1)), no)


if __name__ == "__main__":
    unittest.main()

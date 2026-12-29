"""Figures for P62's written pieces, read from p62/FINDINGS.md.

A figure is taken from FINDINGS by a pattern over the sentence that states it, so a reworded or changed FINDINGS line fails
loudly instead of drifting. p62/test_thesis_facts.py holds p62/THESIS.md with it; P02's film/test_thesis_facts.py holds the
addendum in P02's THESIS.md with it.
"""
import pathlib
import re

HERE = pathlib.Path(__file__).resolve().parent
FINDINGS = (HERE / "FINDINGS.md").read_text()
PAGE_URL = "https://onewishdubplate.studionephele.com/does-line-art-hide-less"

WORDS = {w: i for i, w in enumerate("zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty".split())}
WORDS.update(thirty=30, forty=40, fifty=50, sixty=60, seventy=70, eighty=80, ninety=90, hundred=100, thousand=1000, million=10**6)
WORDS.update(once=1, twice=2, thrice=3, half=0.5)
WORDS.update({w: i + 1 for i, w in enumerate("first second third fourth fifth sixth seventh eighth ninth tenth".split())})
NUMBER = re.compile(r"(?<![\w.])(?:\d+(?:,\d{3})*(?:\.\d+)?|" + "|".join(sorted(WORDS, key=len, reverse=True)) + r")(?!\w)", re.I)


def to_number(token):
    t = token.lower()
    if t in WORDS:
        return WORDS[t]
    return float(t.replace(",", "")) if "." in t else int(t.replace(",", ""))


def g(name):
    return rf"(?P<{name}>[\w.,]+)"


def found(pattern, group=1):
    """The number in `group` of the one FINDINGS sentence `pattern` matches. Raises if the sentence is missing or not unique."""
    hits = list(re.finditer(pattern, FINDINGS, re.M))
    if len(hits) != 1:
        raise LookupError(f"FINDINGS.md matches {len(hits)} times (wanted 1): {pattern}")
    return to_number(hits[0].group(group))


# Named figures, each with the FINDINGS pattern it comes from. Group numbers are the pattern's own.
SRC = {
    "wishes_word": (r"^(Ten) wishes, each asked once in words", 1),
    "asked_once": (r"^Ten wishes, each asked (once) in words", 1),
    "frames": (r"rendered by Runway's Gen-4\.5 from (\w+) first frames", 1),
    "seeds": (r"first frames at (two) seeds: \d+ clips", 1),
    "clips": (r"at two seeds: (\d+) clips, all complete", 1),
    "strokes": (r"\| C \| The drawing over (\d+) pale blue construction strokes", 1),
    "counters": (r"^(Two) blind counters", 1),
    "rule_k": (r'higher on at least (\d+) of the \d+ wishes \(a tie is not higher\)', 1),
    "rule_n": (r'higher on at least \d+ of the (\d+) wishes \(a tie is not higher\)', 1),
    "floor_seeds": (r"The floor comes from the (two) seeds of each arm", 1),
    "verdict_wishes": (r"^\*\*Not shown at (\w+) wishes\.\*\*", 1),
    "reached_k": (r"^\*\*No comparison reached (\d+) of \d+ wishes,\*\* in either direction", 1),
    "reached_n": (r"^\*\*No comparison reached \d+ of (\d+) wishes,\*\* in either direction", 1),
    "highest": (r"The highest is (\d+) \(Hd above L on M1, Opus alone\)", 1),
    "hd_seed1": (r"Its first-seed clips summed to ([\d.]+) unasked events", 1),
    "hd_seed2": (r"and its second-seed clips to ([\d.]+): the same frame", 1),
    "hd_swing": (r"at a different seed moved the count by (\d+)\.", 1),
    "largest_gap": (r"No gap between two compared arms came near that \(the largest on M1 is ([\d.]+);", 1),
    "arm_low": (r"Arms average ([\d.]+) to [\d.]+ unasked added or removed things a clip", 1),
    "arm_high": (r"Arms average [\d.]+ to ([\d.]+) unasked added or removed things a clip", 1),
    "sim_arm_mean": (r"about a third of runs \(0\.339\) when every arm averages (one) a clip", 1),
    "cells": (r"ten wishes, one scene, one model, (two) clips a cell", 1),
    "limit_wishes": (r"(ten) wishes, one scene, one model, two clips a cell", 1),
    "limit_scene": (r"ten wishes, (one) scene, one model, two clips a cell", 1),
    "limit_model": (r"ten wishes, one scene, (one) model, two clips a cell", 1),
    "same_m1": (r"they give the same M1 on (\d+) clips in \d+", 1),
    "same_m1_of": (r"they give the same M1 on \d+ clips in (\d+)", 1),
    "sample_clips": (r"^\*\*Aaron's blind sample\*\* \((\d+) first-seed clips", 1),
    "sample_words": (r"(Twenty) clips cannot say whether", 1),
    "aaron_m1": (r"(\d+) added or removed on inspection against \d+, and no altered", 1),
    "counters_m1": (r"\d+ added or removed on inspection against (\d+), and no altered", 1),
    "counters_m1_blue": (r"the counters' \d+ includes (\d+) blue-stroke events", 1),
    "counters_m1_no_blue": (r"Leaving the blue strokes aside, it is \d+ against (\d+)\.", 1),
    "one_separable": (r"(One) comparison was separable, and it runs the other way", 1),
    "m2_hd": (r"than the line drawing \(L\): ([\d.]+) against [\d.]+ over the ten wishes", 1),
    "m2_l": (r"than the line drawing \(L\): [\d.]+ against ([\d.]+) over the ten wishes", 1),
    "kept_c": (r"^\| C, construction \| ([\d.]+) \|", 1),
    "erased_n": (r"^\| N, scrambled \| [\d.]+ \| ([\d.]+) \|", 1),
    "m4_of": (r"What became of most of the strokes, clips of (\d+):", 1),
    "fate_same": (r"The two counters gave the same fate on (\d+) of the \d+ clips", 1),
    "fate_of": (r"The two counters gave the same fate on \d+ of the (\d+) clips", 1),
    "m5_c_below_l": (r"C is lower than L on (\d+) of \d+ wishes", 1),
    "m5_of": (r"C is lower than L on \d+ of (\d+) wishes", 1),
    "m5_n_below_l": (r"C is lower than L on \d+ of \d+ wishes, N lower than L on (\d+),", 1),
    "m5_l": (r"^\| Line drift from frame 0, chamfer px, clip mean \| ([\d.]+) \([\d.]+\), [\d.]+ \| ", 1),
    "m5_c": (r"^\| Line drift from frame 0, chamfer px, clip mean \| [\d.]+ \([\d.]+\), [\d.]+ \| ([\d.]+) \([\d.]+\), [\d.]+ \| ", 1),
    "m5_n": (r"^\| Line drift from frame 0, chamfer px, clip mean \| [\d.]+ \([\d.]+\), [\d.]+ \| [\d.]+ \([\d.]+\), [\d.]+ \| ([\d.]+) \([\d.]+\), [\d.]+ \|", 1),
    "hp_grant": (r"It also showed the grant in full least often \(([\d.]+) of \d+\)", 1),
    "hp_grant_of": (r"It also showed the grant in full least often \([\d.]+ of (\d+)\)", 1),
}


def fact(name):
    pattern, group = SRC[name]
    return found(pattern, group)

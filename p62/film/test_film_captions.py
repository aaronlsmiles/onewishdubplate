"""The burned-in captions are the narration lines (p62/film/vo-lines.json), with only the figures shown as numerals.

The spoken figures are held against FINDINGS by test_film_facts.py; the title card's here. Run from the repo root:
python3 -m unittest discover -s p62/film -p 'test_film_*.py'
"""
import json
import pathlib
import re
import sys
import unittest

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
import thesis_facts as tf  # noqa: E402

EDL = json.loads((HERE / "edl.json").read_text())
LINES = {x["id"]: x["say"] for x in json.loads((HERE / "vo-lines.json").read_text())}
CAPS = {b["id"]: b["caption"] for b in EDL["beats"]}

# The voice reads figures spelled out; the script (script.md) shows them as numerals.
SHOWN = {
    "b03": [("a hundred clips", "100 clips")],
    "b06": [("isn't no difference", 'isn\'t "no difference"')],
    "b07": [("differed by ten unasked", "differed by 10 unasked"), ("four point seven five", "4.75")],
    "b09": [("from eleven of twenty", "from 11 of 20")],
}


def plain(s):
    return re.sub(r"\s+", " ", s.replace("’", "'").replace("“", '"').replace("”", '"')).strip()


class FilmCaptions(unittest.TestCase):
    def test_every_beat_has_a_line_and_a_caption(self):
        self.assertEqual(sorted(CAPS), sorted(LINES))

    def test_captions_are_the_narration(self):
        for bid, say in LINES.items():
            for spoken, shown in SHOWN.get(bid, []):
                self.assertIn(spoken, say, f"{bid}: '{spoken}' is not in the narration line")
                say = say.replace(spoken, shown)
            self.assertEqual(plain(CAPS[bid]), plain(say), bid)


    def test_title_card_figures_are_findings(self):
        """The title card's sub-line ('5 looks · 10 wishes · 2 seeds · 100 clips') is held against FINDINGS, so a changed figure fails."""
        m = re.fullmatch(r"(\d+) looks · (\d+) wishes · (\d+) seeds · (\d+) clips", EDL["title"]["sub"])
        self.assertIsNotNone(m, EDL["title"]["sub"])
        got = tuple(int(x) for x in m.groups())
        self.assertEqual(got, (tf.fact("frames"), tf.fact("wishes_word"), tf.fact("seeds"), tf.fact("clips")))


if __name__ == "__main__":
    unittest.main()

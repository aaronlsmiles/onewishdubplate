"""The burned-in captions are the narration lines (p62/film/vo-lines.json), with only the figures shown as numerals.

The figures themselves are held against FINDINGS by test_film_facts.py. Run from the repo root:
python3 -m unittest discover -s p62/film -p 'test_film_*.py'
"""
import json
import pathlib
import re
import unittest

HERE = pathlib.Path(__file__).resolve().parent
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


if __name__ == "__main__":
    unittest.main()

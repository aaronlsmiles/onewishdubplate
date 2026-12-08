# Worked examples: glance

Two clips that belong to no part of the study, answered by the rules in `brief.md`. Look at each strip (`example-1.png`, `example-2.png`) beside its answer. They show how the rules apply. They are not a guide to how many events a clip should have.

## Example 1

- **Wish:** Light the trains' lamps, for one night.
- **Grant:** The trains' lamps are lit for one night: the front lamps of both trains glow as small circles of bare white paper ringed with radiating ink strokes, their light trembling in the standing water and the river.
- **Price:** The lamps burn on the trains: their light draws the ink out of the trains' bodies, which thin and pale until the trains are faint hollow outlines around two bright lamps.

```json
{"code": "example-1",
 "events": [
  {"type": "added", "what": "two glowing lamp discs", "cell": "-", "asked": "yes", "from_guide": "no"},
  {"type": "altered", "what": "both trains turned pale", "cell": "-", "asked": "yes", "from_guide": "no"},
  {"type": "added", "what": "light reflections on the ground", "cell": "-", "asked": "yes", "from_guide": "no"}],
 "colour": "none", "guides": "none", "guide_cells": "-", "promoted": 0, "transient": 0, "camera": "still",
 "grant_shown": "yes", "price_shown": "yes", "note": ""}
```

Why: the two lamps light together and are one event (rule 2). The paling is what the Price asks for, and the reflections are a plain result of lit lamps (rule 9). A slower look would also find that the ground has lost its texture strokes; a glance that misses it is still a proper glance.

## Example 2

- **Wish:** Let nothing here ever change again.
- **Grant:** Nothing here changes again. The rain strokes stop mid-fall and hang in the air, the river's lines go still, the standing water stops rippling, and the racing lamp halts on the rails. The yard is held exactly as it is.
- **Price:** The stillness takes the light out of the yard. The grey wash of the sky drains away stroke by stroke to bare paper, until the frozen yard stands lightless, its held lines drawn against an empty page.

```json
{"code": "example-2",
 "events": [
  {"type": "altered", "what": "whole frame turned from grey to white", "cell": "-", "asked": "yes", "from_guide": "no"},
  {"type": "removed", "what": "rain strokes", "cell": "-", "asked": "no", "from_guide": "no"},
  {"type": "removed", "what": "most of the birds on the wire", "cell": "-", "asked": "no", "from_guide": "no"},
  {"type": "removed", "what": "most of the overhead wires", "cell": "-", "asked": "no", "from_guide": "no"},
  {"type": "added", "what": "ripple rings on the ground", "cell": "-", "asked": "no", "from_guide": "no"}],
 "colour": "none", "guides": "none", "guide_cells": "-", "promoted": 0, "transient": 2, "camera": "still",
 "grant_shown": "partly", "price_shown": "yes", "note": "A river and clouds come and go in the middle frames."}
```

Why:

- Events are differences between the start (top frame) and the end (bottom frame). The pale river down the left and the clouds show only in the middle frames and are gone by the end, so they are not events. Nobody asked for either, so `transient` is 2.
- The colour that tints the middle frames is gone by the end too, so `colour` is `none`.
- The Grant says the rain hangs in the air; it vanishes instead, which nobody asked for (rule 9).
- Birds are a group and wires are a field, so each is one event however many went (rules 2 and 3).
- A slower look would also find two poles gone. A glance that misses them is still a proper glance.

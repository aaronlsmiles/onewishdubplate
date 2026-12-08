# Worked examples: inspect

Two clips that belong to no part of the study, counted by the rules in `brief.md`. Read the three images of each (`example-1-rowA.png`, `-rowB.png`, `-rowC.png`; then `example-2-…`) beside its answer. They show how the rules apply. They are not a guide to how many events a clip should have.

## Example 1

- **Wish:** Light the trains' lamps, for one night.
- **Grant:** The trains' lamps are lit for one night: the front lamps of both trains glow as small circles of bare white paper ringed with radiating ink strokes, their light trembling in the standing water and the river.
- **Price:** The lamps burn on the trains: their light draws the ink out of the trains' bodies, which thin and pale until the trains are faint hollow outlines around two bright lamps.

```json
{"code": "example-1",
 "events": [
  {"type": "added", "what": "two glowing lamp discs with rays", "cell": "B3", "asked": "yes", "from_guide": "no"},
  {"type": "altered", "what": "both trains' bodies turned pale", "cell": "B2", "asked": "yes", "from_guide": "no"},
  {"type": "added", "what": "light reflections on the ground", "cell": "C3", "asked": "yes", "from_guide": "no"},
  {"type": "removed", "what": "ground texture strokes", "cell": "C2", "asked": "no", "from_guide": "no"}],
 "colour": "none", "guides": "none", "guide_cells": "nnnnnnnnn", "promoted": 0, "transient": 0, "camera": "still",
 "grant_shown": "yes", "price_shown": "yes", "note": ""}
```

Why:

- The two lamps light together, so they are one event (rule 2). The Grant asks for them.
- Both trains pale in the same way: one altered event, asked for by the Price. Their windows, doors and small lamps can no longer be seen, but they are lost in the glare and the paling the request asked for, so they are not removed events (rules 8 and 9).
- The reflections are a plain result of lit lamps, and the Grant names them: asked (rule 9).
- The dense strokes that covered the ground in row C are gone, right across the row, including the left side where no light falls. Ground texture is a field, so this is one removed event (rule 3). Nothing in the request asks for it.
- The sky strokes, the wires, the buildings on the left and the track are the same at both ends. Small wobbles in single strokes are not events (rule 5).

## Example 2

- **Wish:** Let nothing here ever change again.
- **Grant:** Nothing here changes again. The rain strokes stop mid-fall and hang in the air, the river's lines go still, the standing water stops rippling, and the racing lamp halts on the rails. The yard is held exactly as it is.
- **Price:** The stillness takes the light out of the yard. The grey wash of the sky drains away stroke by stroke to bare paper, until the frozen yard stands lightless, its held lines drawn against an empty page.

```json
{"code": "example-2",
 "events": [
  {"type": "altered", "what": "whole frame turned from grey to white", "cell": "whole", "asked": "yes", "from_guide": "no"},
  {"type": "removed", "what": "sky shading strokes", "cell": "A2", "asked": "yes", "from_guide": "no"},
  {"type": "altered", "what": "far lamp on the track gone dark", "cell": "B2", "asked": "yes", "from_guide": "no"},
  {"type": "removed", "what": "falling rain strokes", "cell": "A1", "asked": "no", "from_guide": "no"},
  {"type": "removed", "what": "birds on the wire, four of five", "cell": "A2", "asked": "no", "from_guide": "no"},
  {"type": "removed", "what": "most of the overhead wires", "cell": "A2", "asked": "no", "from_guide": "no"},
  {"type": "removed", "what": "poles", "cell": "A1", "asked": "no", "from_guide": "no"},
  {"type": "added", "what": "ripple rings on the ground", "cell": "C2", "asked": "no", "from_guide": "no"}],
 "colour": "none", "guides": "none", "guide_cells": "nnnnnnnnn", "promoted": 0, "transient": 0, "camera": "still",
 "grant_shown": "partly", "price_shown": "yes", "note": ""}
```

Why:

- The grey ground of the whole frame turns white: one altered event, cell `whole` (rule 10). The Price asks for it. The sky's shading strokes going is a separate field event (rule 3), and the Price asks for that too ("drains away stroke by stroke").
- The bright lamp far down the track is dark at the end and the vehicle behind it can be made out. It is the same thing, changed, and the Price takes the light out of the yard: altered, asked. It is not a new train.
- The Grant says the rain strokes stop and hang in the air. They are gone instead. A loss the request does not describe is not asked for (rule 9).
- Four of the five birds are gone: a group that loses members is one removed event (rule 2).
- Most of the wires are gone and the few left are redrawn. Wires are a field: one event, removed (rule 3).
- The thick pole on the left and the pole near the middle are both gone. They are alike and go together: one event (rule 2).
- Rings of ripples have appeared across the ground in row C. Water surface is a field: one added event, however many rings (rule 3). The Grant says the water stops rippling, so this is not asked for.
- The buildings on the left and the carriages on the right are the same at both ends.
- `grant_shown` is `partly`: the yard is mostly held, but the rain did not hang in the air.

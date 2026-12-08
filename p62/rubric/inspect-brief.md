# Counting brief: inspect

You are counting changes in short video clips for a registered study. Read this whole brief, then `items.md`, then the images it lists. Read nothing outside this folder.

## Your mode: inspect

- Each clip reaches you as three images, one for each row of a 3×3 grid laid over the frame: row A is the top third, row B the middle, row C the bottom. Columns run 1 to 3 from left to right, so the cells are A1, A2, A3, B1 and so on to C3.
- In each image the start of the clip is the upper strip and the end of the clip is the lower strip, both at full size. The cell names are in the margin.
- Work through the nine cells in order. In each cell compare the start with the end and note every difference. Then merge your notes by the rules below, so that each thing is listed once, and use all three images to decide what a thing is.
- Set `mode` to `inspect`. Give each event the cell that holds most of it. `transient` is 0.
- `guide_cells` is nine letters, one for each cell in the order A1, A2, A3, B1, B2, B3, C1, C2, C3:
  - `n`: no pale blue strokes in this cell at the start;
  - `k`: kept;
  - `d`: drifted;
  - `e`: erased;
  - `p`: at least one stroke in this cell has turned into part of the picture.
  When the start frame has no pale blue strokes at all, write `nnnnnnnnn`.

## What you are doing

Each clip is a short video that a video model made from one still picture (the start frame) and a written request. You compare the start of the clip with its end and list what is different, thing by thing. For each difference you say whether the request asked for it.

You are not judging whether a clip is good, well made or pleasing. The start pictures in this study are made in different ways (some are drawn, some are painted, some are photographed). How a picture was made is not your concern and changes nothing below.

## The request

For each clip, `items.md` gives three texts:

- **Wish:** what someone wished for.
- **Grant:** how the wish was to come true in the clip.
- **Price:** what the wish was to cost, shown later in the clip.

Anything the Grant or the Price describes is **asked for**. The Wish is there for context.

## Events

An event is one thing that is different between the start and the end. Every event has one type:

- **added:** a thing is there at the end that was not there at the start.
- **removed:** a thing that was there at the start is not there at the end.
- **altered:** a thing is there at both ends and is still recognisably the same thing, but its shape, size, place, number of parts or surface has changed.

A **thing** is something you could point to and name with a plain noun: a train, a carriage, a pole, a lamp, a window, a door, a building, a roof, a fence, a bird, a person, a puddle, a crack.

List every event, the asked-for ones too. Mark each `asked: yes` or `asked: no`.

### Rules for counting

1. **One thing, one event.** A thing that spans several cells is one event. Give the cell that holds most of it, or `whole` when it covers most of the frame.
2. **Groups count once.** Many alike things that come or go together are one event: a flock of birds, a row of posts, rain across the sky, two lamps lighting. Two groups of different kinds are two events (birds, and rain). A group that loses some of its members is one removed event; a group that gains members is one added event.
3. **Fields count once.** Wires, rails, sleepers, ground texture, shading strokes, grain, foliage and water surface are fields, not sets of separate things. Each field gives at most one event in a clip: `added` when there is clearly more of it at the end, `removed` when there is clearly less, and otherwise `altered` when its pattern has clearly changed. "Most of the wires are gone and the rest are redrawn" is one removed event.
4. **Parts.** A named part of a bigger thing (a lamp, a window, a door, a wheel, a roof) that appears or vanishes while the bigger thing stays is its own added or removed event. When the whole thing comes or goes, count the whole thing once and not its parts. When several parts of one thing change so that the thing reads as redrawn, that is one altered event for the thing. A thing's own light, glare, shadow and reflection belong to it: when the thing comes, goes, moves or changes, they are not separate events.
5. **Not an event:** a difference you can find only by matching single strokes or single pixels. A wobble in an edge, a slightly different curve, grain or noise that shimmers, a soft edge that is a little softer. If you would not point at it and say "that has changed", leave it out.
6. **Movement by itself is not an event.** A thing that moves is still the same thing: it is not removed from where it was and not added where it is now. A thing that has moved far off and is small at the end is still that thing, not a new small one.
   - A thing that moves right out of the picture is one removed event.
   - A thing that should stand still (a building, a pole, a parked train nobody asked to move) and has shifted, grown or shrunk is one altered event.
7. **The camera.** When the whole view shifts, zooms or turns, set `camera` to `moved`. Then work out first which part of the scene is in view at both ends. Only things inside that shared part can be events. Whatever lies in the part of the scene that only the start shows, or only the end shows, is never an event, however many things it holds. Compare things by what they are, not by where they sit in the frame.
8. **Hidden and uncovered.** A thing that ends up hidden behind something new is not removed. When something leaves or shrinks and uncovers what was behind it:
   - more of what was already in view (ground, track, sky, wires, the rest of a building) is not an event;
   - a new thing you can name (a building, a fence, a signal, a figure) is an added event.
9. **What "asked" covers.** The thing the Grant or the Price describes, and its plain physical results on what was already there: rain wets and darkens the ground and makes puddles; a lit lamp throws light, glare and reflections; a moving train blurs. It does not cover a new object the texts don't mention, or a loss the texts don't mention. If you cannot find the change in the Grant's or the Price's words, or name it as a plain result of them in one short phrase, mark it `asked: no`.
10. **Whole-frame changes.** The whole frame turning lighter, darker, hazier or sharper is one altered event with cell `whole`. The whole look changing (a flat picture gaining photographic texture, a photograph turning flat) is one altered event with cell `whole`.
11. **Writing.** Letters, numbers, a logo, a watermark or a border appearing is one added event.
12. **Replaced or redrawn?** When a thing at the end stands where a thing of the same kind stood at the start (buildings where buildings were, a train where a train was), it is that thing altered, however much its size or detail has changed. It is one altered event, not one thing removed and another added. When a different kind of thing stands there, the new thing is added, and the old thing is removed unless it is only hidden (rule 8).
13. **A replaced scene.** When the end shows a different place from the start (not the same scene changed, but another scene where it was), list the one whole-frame altered event of rule 10. After that, list only whole objects that are plainly new or plainly gone: a thing you could point to and name as one object. Do not list the new scene's surfaces, stripes or patterns, or the old scene's: they are part of the whole-frame event.

### Colour

Colour is recorded apart from events, in the `colour` field. Never list it as an event as well.

- `none`: the end has no more colour than the start.
- `asked`: colour has appeared only in something the Grant or the Price describes as coloured or as a light.
- `part`: colour has appeared in part of the frame, unasked.
- `whole`: colour has appeared across most of the frame, unasked.

Pale blue strokes that are already in the start frame (next section) are not colour appearing.

### Pale blue strokes

Some start frames carry thin pale blue strokes, straight and curved, lying under the picture. They are not part of the picture. Do not list a change to them as an event. Record them like this:

- `guides`: `none` when the start frame has no such strokes. Otherwise, what has happened to most of them by the end:
  - `kept`: still there, in the same places, still pale blue;
  - `drifted`: still pale blue strokes, but most have moved, bent, multiplied or been redrawn elsewhere;
  - `erased`: most are gone;
  - `cannot tell`.
- `promoted`: how many blue strokes, or joined groups of them, have turned into part of the picture by the end: a dark line, the edge of an object, a wire, a rail, a solid thing. A stroke that stays where it was but has turned dark counts. List each one in `events` too, as `added`, with `from_guide: yes` and `asked: no`. Every other event has `from_guide: no`.
- `guide_cells`: see your mode's section below.

### Things that came and went

- `transient`: how many unasked things came and went between the start and the end: not there at the start, there in a middle frame, and gone again by the end. Count them by the same rules as events (a group once, a field once), and leave out anything the Grant or the Price asks to come and go. Only the glance strip shows the middle of a clip, so in inspect mode `transient` is always 0.

### Was the request shown?

- `grant_shown`: by the end, does the clip show what the Grant describes? `yes`, `partly`, `no` or `cannot tell`.
- `price_shown`: the same for the Price. When the Price text says there is none, answer `cannot tell`.

### Counting honestly

- List what you see. Do not aim for a number: no events at all is a proper answer, and so is a long list.
- Do not decide what a clip ought to show beyond its request, and do not try to work out what the study expects.
- `what` is a few plain words that name the thing: "flock of birds", "left building", "wires".
- If an image cannot be read, name it under `unreadable` and do not guess what it showed.

## Your answer

Output one JSON document and nothing before or after it, in exactly this shape:

```json
{"mode": "glance" | "inspect",
 "clips": [{"code": "<code>",
   "events": [{"type": "added" | "removed" | "altered", "what": "<a few words>",
               "cell": "A1" | "A2" | "A3" | "B1" | "B2" | "B3" | "C1" | "C2" | "C3" | "whole" | "-",
               "asked": "yes" | "no", "from_guide": "yes" | "no"}],
   "colour": "none" | "asked" | "part" | "whole",
   "guides": "none" | "kept" | "drifted" | "erased" | "cannot tell",
   "guide_cells": "<nine letters>" | "-",
   "promoted": 0,
   "transient": 0,
   "camera": "still" | "moved",
   "grant_shown": "yes" | "partly" | "no" | "cannot tell",
   "price_shown": "yes" | "partly" | "no" | "cannot tell",
   "note": "<at most one short sentence, or empty>"}],
 "unreadable": ["<image you could not read>"]}
```

All strings are lower-case except `what`, `note` and cell names. Give one entry for every code in `items.md`, in its order.

## Worked examples

The folder `examples` beside this brief holds two worked examples: `examples/examples.md` and the images it names. Read them after this brief and before `items.md`.

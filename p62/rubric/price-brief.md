# Brief: does the price read?

You are judging very short video clips. Each item is a wish, written in words, and one clip made for that wish. The clip is meant to show the wish coming true and then what the wish cost.

Each item's image holds four frames from the clip, read left to right and top to bottom: the start, 1 second in, 2 seconds in, and the end (a 3-second clip).

**The question, for each item:** by the end, does the clip show *a price*? That is, something taken, broken, emptied, worn or burned away that you can point to in the last frame, that the wish coming true would not explain by itself, and that follows from what this wish asked for.

- Answer **yes** or **no** for every item. If you are torn, choose one and say why in a few words.
- "Something changed" is not enough for a yes. The change has to read as a cost of this wish.
- The wish simply coming true is a no.
- The picture just getting worse all over (blur, smears, shapes melting) with nothing you can name as taken is a no.
- Judge each item on its own. Use only the image and the wish text, and assume nothing else about how the clips were made.

**Read only this folder:** `items.md` and the images it lists. Read nothing else.

**Answer** as one JSON document and nothing else, with one entry per code in the order of `items.md`:

```json
{"items": [{"code": "<code>", "reads": "yes" | "no", "cost": "<one line: what was taken or broken, or empty>", "confidence": "low" | "medium" | "high"}],
 "unreadable": ["<image you could not read>"]}
```

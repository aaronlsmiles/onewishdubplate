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

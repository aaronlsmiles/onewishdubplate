# Counting brief: glance

You are counting changes in short video clips for a registered study. Read this whole brief, then `items.md`, then the images it lists. Read nothing outside this folder.

## Your mode: glance

- Each clip reaches you as one image: five frames from the clip stacked top to bottom, the start at the top and the end at the bottom. Each frame is 640 pixels wide.
- Give each strip one look from top to bottom, the way a person watches a three-second clip once. Do not go back over it, do not compare it region by region, and do not open the image a second time.
- Write down only what stood out in that one look. A glance misses things; that is expected, and it is what this pass measures.
- Set `mode` to `glance`. Every event's `cell` is `-`, and `guide_cells` is `-`.
- An event is a difference between the start (the top frame) and the end (the bottom frame). The three frames between are there so you can follow what happened. A thing that comes and goes in between, and is gone by the end, is not an event: it is counted in `transient` instead.

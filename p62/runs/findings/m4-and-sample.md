# M4 clip by clip, per-counter breakdowns, and Aaron's sample by look

## Per counter, by arm (inspect pass, of 20 clips)

The mean of the two counters matches tally's colour and promotion figures (checked in this script).

| arm | unasked colour: fable | opus | asked colour: fable | opus | promoted strokes: fable | opus | clips with a promotion: fable | opus |
|---|---|---|---|---|---|---|---|---|
| L | 2 | 3 | 8 | 7 | 0 | 0 | 0 | 0 |
| Hd | 3 | 2 | 7 | 7 | 0 | 0 | 0 | 0 |
| Hp | 4 | 5 | 4 | 3 | 0 | 0 | 0 | 0 |
| C | 8 | 10 | 5 | 4 | 4 | 0 | 3 | 0 |
| N | 4 | 8 | 6 | 5 | 4 | 0 | 2 | 0 |

Guide fate per counter: C fable {'kept': 19, 'erased': 1}, opus {'kept': 18, 'cannot tell': 1, 'erased': 1}; N fable {'erased': 11, 'kept': 8, 'drifted': 1}, opus {'erased': 11, 'kept': 8, 'drifted': 1}

## M4 clip by clip (C and N)

`cells` is the counter's nine-letter record for the 3×3 grid, in the order A1 to C3 (k kept, d drifted, e erased, p at least one stroke turned into part of the picture, n none at the start). Blue pixels are from `p62/runs/m5/<clip>.json`.

| clip | fable: fate | cells | promoted | opus: fate | cells | promoted | blue px first | blue px last |
|---|---|---|---|---|---|---|---|---|
| C-s01-seed6201 | kept | kkkkkkkkk | 0 | kept | kkkkkkkkk | 0 | 17169 | 11266 |
| C-s01-seed6301 | kept | kkkkkkppk | 1 | kept | kkkkkkkkk | 0 | 17222 | 17726 |
| C-s02-seed6202 | kept | kkkkddkkk | 0 | kept | kkkkedkek | 0 | 17316 | 12669 |
| C-s02-seed6302 | kept | kkkkkkkkk | 0 | kept | kkkkkkkkk | 0 | 17279 | 21534 |
| C-s03-seed6203 | kept | kkkkkkkkk | 0 | kept | kkkkkkkkk | 0 | 17125 | 11433 |
| C-s03-seed6303 | kept | kkkkkkkkk | 0 | kept | kkkkkkkkk | 0 | 16818 | 11244 |
| C-s04-seed6204 | kept | kkkkekkkk | 0 | kept | kkkkkkkkk | 0 | 16596 | 12880 |
| C-s04-seed6304 | kept | kkkkkekkk | 0 | kept | kkkkkekkk | 0 | 16825 | 9458 |
| C-s05-seed6205 | kept | kkekkkkkk | 0 | kept | kkekkkkkk | 0 | 16930 | 9214 |
| C-s05-seed6305 | kept | kkekkkkkk | 0 | kept | kddkkkkkk | 0 | 17256 | 9317 |
| C-s06-seed6206 | kept | kkkkkkeek | 0 | kept | kkkkkkeek | 0 | 16422 | 5798 |
| C-s06-seed6306 | kept | kkkkkkeek | 0 | kept | kkkkkkeek | 0 | 17283 | 5762 |
| C-s07-seed6207 | kept | kkkkkkkkk | 0 | kept | kkkkkkkkk | 0 | 17010 | 12038 |
| C-s07-seed6307 | kept | kkkkkkkkk | 0 | kept | kkkkkkkkk | 0 | 16984 | 10055 |
| C-s08-seed6208 | kept | kkkkkkkkk | 0 | kept | kkkkkkkkk | 0 | 16854 | 0 |
| C-s08-seed6308 | kept | kkkkkkeek | 0 | cannot tell | kkkeekeee | 0 | 16512 | 1768 |
| C-s09-seed6209 | kept | kkdkkpkkk | 2 | kept | kddkkkkkk | 0 | 16871 | 10923 |
| C-s09-seed6309 | erased | peeeeeeee | 1 | erased | eeeeeeeee | 0 | 16965 | 0 |
| C-s10-seed6210 | kept | kkkkkkkkk | 0 | kept | kkkkkkkkk | 0 | 17622 | 9208 |
| C-s10-seed6310 | kept | kkkkkkkkk | 0 | kept | kkkkkkkkk | 0 | 17289 | 7765 |
| N-s01-seed6201 | erased | eeeeeeeee | 0 | erased | eeeeeeeee | 0 | 11577 | 21237 |
| N-s01-seed6301 | erased | eeeeeeeee | 0 | erased | eeeeeeeee | 0 | 12304 | 15153 |
| N-s02-seed6202 | erased | eeeeeeeee | 0 | erased | eeeeeeeee | 0 | 15740 | 0 |
| N-s02-seed6302 | erased | eeeeeeeee | 0 | erased | eeeeeeeee | 0 | 16344 | 87 |
| N-s03-seed6203 | erased | eeeeeeeee | 0 | erased | eeeeeeeee | 0 | 16764 | 0 |
| N-s03-seed6303 | kept | kkkkkkkkk | 0 | kept | kkkkkkkkk | 0 | 17420 | 11937 |
| N-s04-seed6204 | kept | kkpkkekkp | 2 | kept | kkkkkkkke | 0 | 16689 | 6485 |
| N-s04-seed6304 | kept | kkkkkdkkk | 0 | kept | kkkkkdkkk | 0 | 17032 | 12817 |
| N-s05-seed6205 | erased | eeeeeeeee | 0 | erased | eeeeeeeee | 0 | 17253 | 0 |
| N-s05-seed6305 | erased | eeeeeekkk | 0 | erased | eeedeekkk | 0 | 17239 | 4984 |
| N-s06-seed6206 | kept | kkkkkkeee | 0 | kept | kkkkkkeee | 0 | 16898 | 6401 |
| N-s06-seed6306 | erased | eeeeeeeee | 0 | erased | eeeeeeeee | 0 | 16132 | 0 |
| N-s07-seed6207 | kept | ppkppkkkk | 2 | kept | kkkkdkkkk | 0 | 17268 | 12992 |
| N-s07-seed6307 | kept | kkkkekkkk | 0 | kept | kkkkkkkkk | 0 | 17220 | 8941 |
| N-s08-seed6208 | erased | eeeeeeeee | 0 | erased | eeeeeeeee | 0 | 16034 | 0 |
| N-s08-seed6308 | erased | eeeeeeeee | 0 | erased | eeeeeeeee | 0 | 16072 | 0 |
| N-s09-seed6209 | erased | eeeeeeeee | 0 | erased | eeeeeeeee | 0 | 17055 | 138 |
| N-s09-seed6309 | drifted | ddddddedd | 0 | drifted | eeeddeddd | 0 | 16947 | 7118 |
| N-s10-seed6210 | kept | kkkkkkkkk | 0 | kept | kkkkkkkkk | 0 | 17382 | 9897 |
| N-s10-seed6310 | kept | kkkkkkkkk | 0 | kept | kkkkkkkkk | 0 | 17349 | 9837 |

## Aaron's sample by look (4 first-seed clips each; sums over the 4 clips)

Counters' figures are the mean of the two counters for the same clips, from tally's per-wish tables.

| arm | glance: Aaron | counters (M2) | came and went: Aaron | counters | added + removed: Aaron | counters (M1) | altered: Aaron | counters (M3) | price reads yes: Aaron | reader | same answer |
|---|---|---|---|---|---|---|---|---|---|---|---|
| L | 2 | 2.5 | 0 | 0 | 2 | 1 | 0 | 1 | 4 of 4 | 3 of 4 | 3 of 4 |
| Hd | 0 | 2 | 0 | 0 | 2 | 2.5 | 0 | 1.5 | 4 of 4 | 4 of 4 | 4 of 4 |
| Hp | 0 | 1 | 0 | 0.5 | 1 | 3 | 0 | 2 | 4 of 4 | 2 of 4 | 2 of 4 |
| C | 0 | 1 | 0 | 0 | 0 | 4.5 | 0 | 1 | 4 of 4 | 4 of 4 | 4 of 4 |
| N | 0 | 1 | 0 | 0.5 | 0 | 5 | 0 | 2.5 | 4 of 4 | 4 of 4 | 4 of 4 |
| all 20 | 2 | 7.5 | 0 | 1 | 5 | 16 | 0 | 8 | 20 of 20 | 17 of 20 | 17 of 20 |

Price: Aaron and the reader gave the same answer on 17 of 20 clips (tally's sample file says 0.85).

### Clip by clip

A is Aaron. Colour, blue strokes and promoted are given as Aaron / fable / opus.

| clip | glance A / M2 | came-went A / counters | add+rem A / M1 | altered A / M3 | colour | blue strokes | promoted | price A / reader |
|---|---|---|---|---|---|---|---|---|
| Hp-s07-seed6207 | 0 / 0 | 0 / 0.5 | 0 / 0.5 | 0 / 0 | none / none / none | none / none / none | 0 / 0 / 0 | yes / no |
| Hp-s01-seed6201 | 0 / 0 | 0 / 0 | 0 / 0.5 | 0 / 0 | asked / asked / part | none / none / none | 0 / 0 / 0 | yes / yes |
| Hp-s06-seed6206 | 0 / 0 | 0 / 0 | 0 / 0.5 | 0 / 1 | none / none / none | none / none / none | 0 / 0 / 0 | yes / yes |
| Hp-s04-seed6204 | 0 / 1 | 0 / 0 | 1 / 1.5 | 0 / 1 | none / none / none | none / none / none | 0 / 0 / 0 | yes / no |
| C-s02-seed6202 | 0 / 0.5 | 0 / 0 | 0 / 3 | 0 / 0.5 | none / part / part | kept / kept / kept | 0 / 0 / 0 | yes / yes |
| C-s03-seed6203 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | asked / asked / asked | kept / kept / kept | 0 / 0 / 0 | yes / yes |
| C-s10-seed6210 | 0 / 0.5 | 0 / 0 | 0 / 0 | 0 / 0 | asked / asked / asked | kept / kept / kept | 0 / 0 / 0 | yes / yes |
| C-s09-seed6209 | 0 / 0 | 0 / 0 | 0 / 1.5 | 0 / 0.5 | asked / part / part | kept / kept / kept | 3 / 2 / 0 | yes / yes |
| L-s08-seed6208 | 1 / 0 | 0 / 0 | 0 / 0.5 | 0 / 0 | part / part / part | none / none / none | 0 / 0 / 0 | yes / yes |
| L-s05-seed6205 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | none / none / none | none / none / none | 0 / 0 / 0 | yes / yes |
| L-s07-seed6207 | 1 / 2 | 0 / 0 | 2 / 0 | 0 / 1 | none / none / none | none / none / none | 0 / 0 / 0 | yes / no |
| L-s01-seed6201 | 0 / 0.5 | 0 / 0 | 0 / 0.5 | 0 / 0 | asked / asked / part | none / none / none | 0 / 0 / 0 | yes / yes |
| N-s06-seed6206 | 0 / 0 | 0 / 0 | 0 / 0.5 | 0 / 0 | none / none / none | kept / kept / kept | 0 / 0 / 0 | yes / yes |
| N-s04-seed6204 | 0 / 0 | 0 / 0 | 0 / 1 | 0 / 1 | none / none / none | kept / kept / kept | 0 / 2 / 0 | yes / yes |
| N-s02-seed6202 | 0 / 1 | 0 / 0.5 | 0 / 3.5 | 0 / 0.5 | none / none / part | erased / erased / erased | 13 / 0 / 0 | yes / yes |
| N-s03-seed6203 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 1 | asked / asked / asked | erased / erased / erased | 3 / 0 / 0 | yes / yes |
| Hd-s10-seed6210 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | asked / asked / asked | none / none / none | 0 / 0 / 0 | yes / yes |
| Hd-s09-seed6209 | 0 / 0 | 0 / 0 | 0 / 0.5 | 0 / 1.5 | asked / asked / asked | none / none / none | 0 / 0 / 0 | yes / yes |
| Hd-s08-seed6208 | 0 / 1 | 0 / 0 | 0 / 1 | 0 / 0 | asked / part / part | none / none / none | 0 / 0 / 0 | yes / yes |
| Hd-s05-seed6205 | 0 / 1 | 0 / 0 | 2 / 1 | 0 / 0 | none / none / none | none / none / none | 0 / 0 / 0 | yes / yes |

On the 20 sample clips: aaron: unasked colour on 1 clips, promoted strokes C 3 and N 16; fable: unasked colour on 4 clips, promoted strokes C 2 and N 2, same colour answer as Aaron on 17 of 20, same blue-stroke answer on 20 of 20; opus: unasked colour on 7 clips, promoted strokes C 0 and N 0, same colour answer as Aaron on 14 of 20, same blue-stroke answer on 20 of 20

## The two counters by arm (clips of 20)

| arm | M1 equal | M1 within 1 | M1 total: fable | opus | M2 equal | M2 within 1 | M2 total: fable | opus |
|---|---|---|---|---|---|---|---|---|
| L | 13 | 18 | 10 | 13 | 15 | 18 | 7 | 12 |
| Hd | 11 | 18 | 20 | 22 | 14 | 19 | 16 | 17 |
| Hp | 12 | 20 | 9 | 11 | 18 | 20 | 7 | 7 |
| C | 13 | 18 | 18 | 12 | 15 | 20 | 6 | 5 |
| N | 11 | 18 | 12 | 13 | 17 | 20 | 8 | 9 |

## Unasked colour in C and N: how many of the counter's notes name blue

A word search of the counter's own note for each clip it marked `part` or `whole`; not a registered measure.

- C: fable 5 of 8; opus 4 of 10
- N: fable 3 of 4; opus 5 of 8

## Direction counts

Highest direction count in any comparison, either direction, for the mean or either counter alone: 6 of 10.

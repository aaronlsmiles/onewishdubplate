# P02 as shipped, beside the swap arms (exploratory; not an arm)

## Check

This script's counting, run on the swap's own counts and key, reproduces tally 1.5's arm sums exactly: M1 {'L': 5.75, 'Hd': 10.5, 'Hp': 5.0, 'C': 7.5, 'N': 6.25}; M2 {'L': 4.75, 'Hd': 8.25, 'Hp': 3.5, 'C': 2.75, 'N': 4.25}.

## P02 as shipped, clip by clip

Unasked events per clip. M1 and M3 are from the inspect pass, M2 and transient from the glance pass. One clip per wish; the clips are chained and were asked with the picture in view.

| wish | M1 fable | M1 opus | M1 mean | M2 fable | M2 opus | M2 mean | M3 mean | transient mean |
|---|---|---|---|---|---|---|---|---|
| s01 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 |
| s02 | 3 | 3 | 3 | 3 | 2 | 2.5 | 0 | 0 |
| s03 | 2 | 2 | 2 | 1 | 0 | 0.5 | 0 | 0 |
| s04 | 2 | 0 | 1 | 2 | 1 | 1.5 | 1 | 0 |
| s05 | 0 | 0 | 0 | 0 | 0 | 0 | 3 | 0 |
| s06 | 0 | 2 | 1 | 0 | 0 | 0 | 1 | 0 |
| s07 | 0 | 2 | 1 | 1 | 0 | 0.5 | 0.5 | 0 |
| s08 | 1 | 1 | 1 | 2 | 1 | 1.5 | 0.5 | 1.5 |
| s09 | 3 | 3 | 3 | 1 | 1 | 1 | 0.5 | 1 |
| s10 | 0 | 0 | 0 | 1 | 0 | 0.5 | 0 | 1 |
| **sum of 10** | 11 | 13 | 12 | 11 | 5 | 8 | 6.5 | 4.5 |

## Mean per clip, beside the swap arms

Swap arms: tally's arm sum ÷ 10 (20 clips each). Shipped: sum ÷ 10 (10 clips).

| | clips | M1 per clip | M2 per clip | M3 per clip | transient per clip | hidden share (M1 − M2) / M1 |
|---|---|---|---|---|---|---|
| P02 as shipped | 10 | 1.2 | 0.8 | 0.65 | 0.45 | 0.333 |
| L | 20 | 0.575 | 0.475 | 0.45 | 0.1 | 0.174 |
| Hd | 20 | 1.05 | 0.825 | 0.475 | 0.025 | 0.214 |
| Hp | 20 | 0.5 | 0.35 | 0.625 | 0.025 | 0.300 |
| C | 20 | 0.75 | 0.275 | 0.35 | 0.05 | 0.633 |
| N | 20 | 0.625 | 0.425 | 0.35 | 0.1 | 0.320 |

## Other fields (inspect pass, clips of 10, per counter)

- colour: fable {'none': 10}; opus {'none': 10}
- camera: fable {'still': 10}; opus {'still': 10}
- grant_shown: fable {'yes': 5, 'partly': 3, 'no': 2}; opus {'partly': 4, 'no': 3, 'yes': 2, 'cannot tell': 1}
- price_shown: fable {'yes': 3, 'partly': 7}; opus {'yes': 4, 'partly': 4, 'no': 2}
- guides: fable {'none': 10}; opus {'none': 10}

## The two counters on the ten shipped clips

- M1: equal 0.70, within 1 0.70, mean difference (fable − opus) -0.20
- M2: equal 0.40, within 1 1.00, mean difference (fable − opus) +0.60

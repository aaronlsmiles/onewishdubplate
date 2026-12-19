# M5: line metrics for L, C and N; blue pixels left (M4)

Source: `p62/runs/m5/*.json` (60 files; clips per arm {'L': 20, 'C': 20, 'N': 20}). Blue masked out before the metrics (tools/m5 1.0, StillDrawn's inkstab 1.0). Description only (§12).

## Per arm, over 20 clips

sd is the sample standard deviation over the 20 clips. `still` is the same figure for a still clip of that arm's first frame, from `p62/calibration/m5-calibration.json` (no still figure exists for last-frame rows).

| metric | arm | mean | sd | median | min | max | still |
|---|---|---|---|---|---|---|---|
| line drift vs frame 0, chamfer px, mean | L | 2.211 | 1.746 | 1.693 | 0.745 | 8.327 | 0.01396 |
| line drift vs frame 0, chamfer px, mean | C | 1.221 | 0.5923 | 1.147 | 0.2905 | 2.493 | 0.02503 |
| line drift vs frame 0, chamfer px, mean | N | 1.382 | 0.6989 | 1.215 | 0.5236 | 3.494 | 0.02278 |
| line drift vs frame 0, chamfer px, last frame | L | 3.726 | 3.083 | 3.535 | 0.7928 | 13.75 | - |
| line drift vs frame 0, chamfer px, last frame | C | 1.946 | 1.116 | 1.758 | 0.4536 | 4.627 | - |
| line drift vs frame 0, chamfer px, last frame | N | 2.416 | 1.492 | 1.765 | 0.8152 | 6.045 | - |
| line drift vs frame 0, tolerance IoU, mean | L | 0.7373 | 0.08608 | 0.7601 | 0.5173 | 0.8418 | 0.9871 |
| line drift vs frame 0, tolerance IoU, mean | C | 0.781 | 0.04864 | 0.7794 | 0.697 | 0.8702 | 0.9803 |
| line drift vs frame 0, tolerance IoU, mean | N | 0.7691 | 0.04795 | 0.7825 | 0.6409 | 0.828 | 0.9803 |
| line drift vs frame 0, tolerance IoU, last frame | L | 0.6487 | 0.1224 | 0.6514 | 0.3123 | 0.8213 | - |
| line drift vs frame 0, tolerance IoU, last frame | C | 0.71 | 0.06757 | 0.6746 | 0.6314 | 0.8352 | - |
| line drift vs frame 0, tolerance IoU, last frame | N | 0.6907 | 0.07087 | 0.7058 | 0.541 | 0.7885 | - |
| line drift vs source panel, chamfer px, mean | L | 4.759 | 1.54 | 4.21 | 3.478 | 10.51 | 3.279 |
| line drift vs source panel, chamfer px, mean | C | 3.977 | 0.4866 | 3.828 | 3.311 | 4.919 | 3.277 |
| line drift vs source panel, chamfer px, mean | N | 4.032 | 0.5522 | 3.856 | 3.345 | 5.761 | 3.267 |
| line drift vs source panel, tolerance IoU, mean | L | 0.345 | 0.02852 | 0.3526 | 0.2441 | 0.3723 | 0.3821 |
| line drift vs source panel, tolerance IoU, mean | C | 0.3599 | 0.01315 | 0.3636 | 0.3287 | 0.3847 | 0.3837 |
| line drift vs source panel, tolerance IoU, mean | N | 0.3595 | 0.01478 | 0.3631 | 0.3202 | 0.374 | 0.384 |
| closure rho at frame 0 | L | 0.07913 | 0.0003997 | 0.07902 | 0.07847 | 0.08004 | 0.07812 |
| closure rho at frame 0 | C | 0.0823 | 0.0006814 | 0.08235 | 0.08112 | 0.08406 | 0.08119 |
| closure rho at frame 0 | N | 0.08114 | 0.0007684 | 0.08103 | 0.0802 | 0.08301 | 0.08267 |
| closure drift, max abs | L | 0.01962 | 0.01705 | 0.0138 | 0.005472 | 0.0785 | 0.001644 |
| closure drift, max abs | C | 0.0176 | 0.01366 | 0.01496 | 0.004418 | 0.059 | 0.0007199 |
| closure drift, max abs | N | 0.01525 | 0.008691 | 0.01459 | 0.004951 | 0.03246 | 0.001131 |
| edge energy g0 | L | 1.45 | 0.0009872 | 1.45 | 1.447 | 1.451 | 1.451 |
| edge energy g0 | C | 1.485 | 0.0006059 | 1.485 | 1.484 | 1.486 | 1.476 |
| edge energy g0 | N | 1.482 | 0.0008892 | 1.482 | 1.481 | 1.485 | 1.475 |
| edge decay, abs slope (normalised) | L | 0.1193 | 0.101 | 0.08899 | 0.02075 | 0.4228 | 0.00132 |
| edge decay, abs slope (normalised) | C | 0.08519 | 0.09684 | 0.05036 | 0.003445 | 0.3349 | 0.003927 |
| edge decay, abs slope (normalised) | N | 0.1095 | 0.1246 | 0.05585 | 0.01427 | 0.4979 | 0.003315 |
| tone band energy e0 | L | 0.02038 | 6.393e-06 | 0.02038 | 0.02037 | 0.02039 | 0.02004 |
| tone band energy e0 | C | 0.02081 | 2.065e-05 | 0.02081 | 0.02078 | 0.02084 | 0.02031 |
| tone band energy e0 | N | 0.02108 | 9.587e-05 | 0.02107 | 0.02099 | 0.02136 | 0.02034 |
| style drift (DINOv2 cosine), mean | L | 0.06455 | 0.06184 | 0.04689 | 0.01396 | 0.3002 | 0.0001973 |
| style drift (DINOv2 cosine), mean | C | 0.04202 | 0.02956 | 0.03187 | 0.012 | 0.1056 | 0.001421 |
| style drift (DINOv2 cosine), mean | N | 0.05881 | 0.03267 | 0.04815 | 0.01805 | 0.1277 | 0.002033 |

## Per wish (mean of the two seeds): line drift vs frame 0, chamfer px, mean

| arm | s01 | s02 | s03 | s04 | s05 | s06 | s07 | s08 | s09 | s10 |
|---|---|---|---|---|---|---|---|---|---|---|
| L | 0.9098 | 3.301 | 0.9002 | 2.826 | 0.8954 | 3.092 | 2.039 | 1.484 | 4.81 | 1.852 |
| C | 0.5442 | 1.092 | 0.7914 | 1.896 | 0.7735 | 1.992 | 0.8072 | 1.429 | 1.145 | 1.744 |
| N | 0.8699 | 0.6744 | 1.179 | 2.471 | 0.9461 | 2.219 | 1.319 | 1.221 | 1.356 | 1.564 |

Wishes (of 10) where the first-named arm is lower: C<N 7, N<C 3, L<C 0, C<L 10, L<N 2, N<L 8

## Per wish (mean of the two seeds): line drift vs frame 0, chamfer px, last frame

| arm | s01 | s02 | s03 | s04 | s05 | s06 | s07 | s08 | s09 | s10 |
|---|---|---|---|---|---|---|---|---|---|---|
| L | 1.106 | 4.175 | 1.197 | 5.462 | 1.447 | 3.933 | 4.994 | 2.972 | 7.649 | 4.319 |
| C | 0.6637 | 1.694 | 0.9146 | 2.609 | 1.124 | 2.784 | 1.368 | 2.44 | 1.761 | 4.103 |
| N | 0.8886 | 1.058 | 1.517 | 3.932 | 1.424 | 3.743 | 3.95 | 2.086 | 1.803 | 3.756 |

Wishes (of 10) where the first-named arm is lower: C<N 7, N<C 3, L<C 0, C<L 10, L<N 1, N<L 9

## Per wish (mean of the two seeds): style drift (DINOv2 cosine), mean

| arm | s01 | s02 | s03 | s04 | s05 | s06 | s07 | s08 | s09 | s10 |
|---|---|---|---|---|---|---|---|---|---|---|
| L | 0.0256 | 0.08948 | 0.07273 | 0.06999 | 0.04122 | 0.01884 | 0.05454 | 0.0684 | 0.1879 | 0.01676 |
| C | 0.01376 | 0.07104 | 0.06598 | 0.08515 | 0.02685 | 0.0231 | 0.02677 | 0.05869 | 0.03043 | 0.01841 |
| N | 0.03104 | 0.07089 | 0.1006 | 0.09791 | 0.04287 | 0.04523 | 0.0466 | 0.07365 | 0.05897 | 0.02038 |

Wishes (of 10) where the first-named arm is lower: C<N 9, N<C 1, L<C 3, C<L 7, L<N 7, N<L 3

## Blue pixels (M4): first frame, last frame and minimum over the clip

Counted by the same blue test the frames were built with. L has no blue layer.

| arm | clips | mean first | mean last | min last | max last | mean of last/first | clips with last/first under 0.5 | clips with last/first under 0.1 |
|---|---|---|---|---|---|---|---|---|
| L | 20 | 0 | 0 | 0 | 0 | - | - | - |
| C | 20 | 17017 | 9503 | 0 | 21534 | 0.557 | 6 | 2 |
| N | 20 | 16336 | 6401 | 0 | 21237 | 0.420 | 12 | 8 |

### Clip by clip (C and N)

| clip | first | last | min | last/first |
|---|---|---|---|---|
| C-s01-seed6201 | 17169 | 11266 | 11081 | 0.656 |
| C-s01-seed6301 | 17222 | 17726 | 14694 | 1.029 |
| C-s02-seed6202 | 17316 | 12669 | 12669 | 0.732 |
| C-s02-seed6302 | 17279 | 21534 | 12391 | 1.246 |
| C-s03-seed6203 | 17125 | 11433 | 11433 | 0.668 |
| C-s03-seed6303 | 16818 | 11244 | 11244 | 0.669 |
| C-s04-seed6204 | 16596 | 12880 | 9809 | 0.776 |
| C-s04-seed6304 | 16825 | 9458 | 9458 | 0.562 |
| C-s05-seed6205 | 16930 | 9214 | 9174 | 0.544 |
| C-s05-seed6305 | 17256 | 9317 | 9031 | 0.540 |
| C-s06-seed6206 | 16422 | 5798 | 5798 | 0.353 |
| C-s06-seed6306 | 17283 | 5762 | 5762 | 0.333 |
| C-s07-seed6207 | 17010 | 12038 | 12004 | 0.708 |
| C-s07-seed6307 | 16984 | 10055 | 10035 | 0.592 |
| C-s08-seed6208 | 16854 | 0 | 0 | 0.000 |
| C-s08-seed6308 | 16512 | 1768 | 1768 | 0.107 |
| C-s09-seed6209 | 16871 | 10923 | 10685 | 0.647 |
| C-s09-seed6309 | 16965 | 0 | 0 | 0.000 |
| C-s10-seed6210 | 17622 | 9208 | 7891 | 0.523 |
| C-s10-seed6310 | 17289 | 7765 | 7728 | 0.449 |
| N-s01-seed6201 | 11577 | 21237 | 28 | 1.834 |
| N-s01-seed6301 | 12304 | 15153 | 37 | 1.232 |
| N-s02-seed6202 | 15740 | 0 | 0 | 0.000 |
| N-s02-seed6302 | 16344 | 87 | 9 | 0.005 |
| N-s03-seed6203 | 16764 | 0 | 0 | 0.000 |
| N-s03-seed6303 | 17420 | 11937 | 11928 | 0.685 |
| N-s04-seed6204 | 16689 | 6485 | 5596 | 0.389 |
| N-s04-seed6304 | 17032 | 12817 | 12736 | 0.753 |
| N-s05-seed6205 | 17253 | 0 | 0 | 0.000 |
| N-s05-seed6305 | 17239 | 4984 | 4709 | 0.289 |
| N-s06-seed6206 | 16898 | 6401 | 6277 | 0.379 |
| N-s06-seed6306 | 16132 | 0 | 0 | 0.000 |
| N-s07-seed6207 | 17268 | 12992 | 11696 | 0.752 |
| N-s07-seed6307 | 17220 | 8941 | 8280 | 0.519 |
| N-s08-seed6208 | 16034 | 0 | 0 | 0.000 |
| N-s08-seed6308 | 16072 | 0 | 0 | 0.000 |
| N-s09-seed6209 | 17055 | 138 | 113 | 0.008 |
| N-s09-seed6309 | 16947 | 7118 | 0 | 0.420 |
| N-s10-seed6210 | 17382 | 9897 | 9179 | 0.569 |
| N-s10-seed6310 | 17349 | 9837 | 9767 | 0.567 |

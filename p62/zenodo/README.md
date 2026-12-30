# Does Line Art Hide Less? (P62): the record

doi:10.5281/zenodo.25781069 · Aaron Smiles, Studio Nephele · 30 December 2026 · version 1.1.0

A registered test of one question: does a video model slip in more changes nobody asked for when the first frame is a plain line drawing than when it is painted or photographic? The same railway yard was made five ways: line art, a painted look, a photographic look, line art over 85 pale blue construction strokes, and the same strokes scrambled. Ten wishes, each asked once in words, were rendered by Runway Gen-4.5 from every first frame at two seeds: 100 clips. Two blind counters, Claude Opus 5.5 and Claude Fable 5.2, listed each clip's changes.

**The answer: not shown at ten wishes.** Every registered verdict does not meet, and almost every comparison was not separable: on the main count, the noise floor set by two seeds of the same look was larger than any gap between looks. That is not "no difference"; the test could not tell the looks apart.

## What version 1.1.0 corrects

No clip, count, verdict or measure changed. The words did, in these places:

- This page and the record's description said the swing between two seeds was larger than any gap between looks. That holds on the main count only; on the counters' quick glance, the painted look and the line drawing did separate.
- The essay said the roll of the dice mattered more than the look. The test was too small to say which matters more.
- The essay and the findings now name the pairs that "no gap" and "no comparison" cover: the pairs the test compared, not every pair of looks.
- The essay compares the author's own count with the counters' with the blue strokes left out on both sides, 5 against 14 (it was 5 against 16), and says that the drawing over scrambled strokes also drifted less than the bare drawing, on 8 of 10 wishes.
- The film says the same in its narration and captions; `clips.csv` lists the new cut.

Version 1.0.0 stays at doi:10.5281/zenodo.25434447.

## The files

- `THESIS.md`: the essay, "The dice before the drawing".
- `FINDINGS.md`: the result, verdict by verdict, as written from the tally.
- `PREREGISTRATION.md`: the registration, as amended by its one dated deviation (§16). The registered text is at the git tag `p62-registered` (commit a2e1fa59e1ec6d5a9a8a95b07474f0ab3908fffb).
- `clips.csv`: the 100 clips and the film. For each clip: its look (`arm`: L line art, Hd painted, Hp photographic, C construction guides, N scrambled), wish, seed, the web copy's address on the media host with its size and sha256, and the original's path in the repository with its sha256.
- `p62.zip`: the study folder `p62/` of https://github.com/aaronlsmiles/onewishdubplate at the commit named in `SOURCE.txt`: the frames P62 made, the prompts, the rubric, the pack codes, the counts, the key, the tally, the calibration, the analysis scripts, the film's pipeline and this record's own files. The files listed in `EXCLUDED.csv` are left out of it (below).
- `EXCLUDED.csv`: every file of the folder that is not in the zip, with its sha256 and why.

## What is not in this record, and where it is

The clips are Runway Gen-4.5 outputs and the photographic first frame started from a Nano Banana 2.1 still made through Runway. Like One Wish Dubplate's own clips, they are published and not licensed for reuse, so they are not in a CC BY record. They stay in the public repository (`p62/runs/clips/`, `p62/frames/picked/`) and on the media host, and `clips.csv` and `EXCLUDED.csv` fix each one by its sha256. The same goes for the rubric's example strips, which are stills cut from clips.

## Licences

The text and data here are CC BY 4.0. The code inside `p62.zip` (`tools/`, the analysis scripts, the film pipeline) is under the MIT licence of the repository. The line art, construction and scrambled frames derive from StillDrawn panel est-line-2 by Aaron Smiles (doi:10.5281/zenodo.23072784), CC BY 4.0, as does the painted frame, which was made on this machine.

## Links

- The side-by-side page, every clip at both seeds: https://onewishdubplate.studionephele.com/does-line-art-hide-less
- The film: https://media.studionephele.com/onewishdubplate/p62/films/v2/film-16x9.mp4
- The repository: https://github.com/aaronlsmiles/onewishdubplate (the parent work, One Wish Dubplate, and P62 under `p62/`)

# The film's score (made with Suno, by hand)

Made by Aaron in the Suno web app (manual route, 3 Nov 2026; the MCP is blocked on Suno's side). It counts as Aaron's own music when labelled and credited (audio rule A, as P63's call 12): the end card says "Score made with Suno". The audio files in this folder are gitignored; this README, the prompt and the take log are tracked.

## How to make it

1. In Suno, **Create → Custom**. Turn **Instrumental** on (no lyrics).
2. **Song title:** `The Price`
3. **Style of music:** paste the block below.
4. **Exclude styles** (if the field is there): paste the second block.
5. Create, and listen to both takes it gives. If neither fits, create once more (four takes at most).
6. Download the keeper (WAV if your plan offers it, else MP3) into this folder as `score-take-1.wav` (and `score-take-2.wav`, ... for any other you like). Note each take's Suno link in the log below, or tell Claude which one you'd keep.

### Style of music

```
Instrumental. Minimal ambient chamber piece, 80 BPM, 4/4, about two minutes. Sparse felt piano and a low bowed cello, with soft bowed-metal shimmer and faint tape hiss in a dry, close room. Patient and restrained, like ink drawn slowly on paper: quiet, a little uneasy, a sense that everything has a cost. Opens on a single held piano note and silence. A simple four-bar piano figure repeats and gathers; the cello enters low underneath; small swells, never a climax. Halfway, it thins to almost nothing, then returns softer. Ends on an unresolved held chord that fades out.
```

### Exclude styles

```
drums, percussion, beat, vocals, choir, synth lead, EDM, trailer, epic, risers, cinematic hits, orchestra
```

## Why these choices

- **80 BPM** makes a bar 3 s, so the edit's cuts land on bar lines (the script's beats are at 0, 5, 12, 30, 50, 65, 78, 92 s; the edit nudges each to the nearest bar).
- **Thins halfway** gives the fork (50 s) its quiet; the edit cuts the music out under the laws (92 s), whatever the take does there.
- **About two minutes**: longer than the film (106 s), so the edit can choose where to start.

## Take log

| Take | Date | Suno link | File | Kept? | Notes |
|---|---|---|---|---|---|
| 1 | 3 Nov 2026 | Suno web app, Custom create, 3 Nov 2026 | `score-take-1.wav` (48 kHz stereo, 3:39, −16.3 LUFS integrated, true peak −3.9 dBTP) | yes (the one take) | It thins at 108–120 s and 168–192 s (about −24 dB mean against about −17 elsewhere). Suggested in-point **58 s**: the film's 0 s is the track's 58 s, so the first thinning lands on the fork (film 50–62 s), and the music cuts under the laws at film 92 s (track 150 s). |

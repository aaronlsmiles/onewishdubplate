# The film's score (made with Suno, by hand)

Made by Aaron in the Suno web app (manual route, 3 Nov 2026; the MCP is blocked on Suno's side). It counts as Aaron's own music when labelled and credited (audio rule A, as P63's call 12): the end card says "Score made with Suno". The audio files in this folder are gitignored; this README, the prompt and the take log are tracked.

## Rights

Aaron's Suno account is on the **Pro** plan (confirmed by Aaron, 4 Nov 2026; the take was made on it on 3 Nov 2026), so the take is covered by the commercial-rights terms Suno attaches to paid plans. The take is an original Custom create (not a Remix), downloaded as a WAV from the web app (an approved channel).

From Suno's Terms of Service (https://suno.com/terms, "Date of Last Revision: August 10, 2026", "Effective Date: September 3, 2026", fetched 4 Nov 2026), verbatim:

> **Pro and Premier Accounts**: Subject to your compliance with these Terms of Service, if you are a user who has subscribed to the Pro or Premier paid tier of the Service, Suno hereby assigns to you all of its right, title and interest in and to any Output owned by Suno and generated from Submissions made by you through the Service, provided such Output will remain subject to these Terms of Service including any applicable commercial use restrictions. Due to the nature of machine learning, Suno makes no representation or warranty to you that any copyright will vest in any Output.

> **Permitted Commercial Use**: You may commercially exploit Output solely to the extent it adheres to Suno's Conditions of Access and Use as outlined above provided you have obtained a permitted download of that Output in accordance with the download allocations for your applicable service tier (each, a "Download"). You may not commercially exploit Output that has not been downloaded by you through an approved channel under these Terms of Service.

> Any assignment made to you under the paragraphs above, and the commercial use rights described in this paragraph with respect to a Download you have obtained, are perpetual and are not affected by your exhaustion of your Download allotment, by any later change to allotments or pricing, or by the expiry, cancellation, downgrade or suspension of your subscription. Nothing in this paragraph permits commercial use of any Remix.

So the rights survive a later cancellation. Suno gives no warranty that copyright vests in the output.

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

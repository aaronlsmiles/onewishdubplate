# Rewish · readback

Asked again in place in world/world.json, n006 only; lanes, status and source kept. No Runway call. 1 nodes, 1 arbiter calls (claude-opus-5-5). Written 2026-11-02T08:05:54.908Z.

## n006 · "Let the river run dry."

Role: rewish (the old answer had the price at 2 s) · expected: fork

Shown before the stamp:

> Reading: The wish asks that the river run dry. Paid by and term are both blank, so the price is taken from the nearest thing and the charge lasts forever. The standing river says a broad river runs along the left of the track, so a dry river cannot share its world.
> Paid by: nearest · Term: forever

Taken automatically (no one at the terminal) at 2026-11-02T08:05:54.899Z.

- Verdict: fork (expected fork), contradicts n002; node n006 on b1
- Grant: The river runs dry. Along the left of the track, between the rails and the low buildings, the pale ground where the river ran drains. It lightens and cracks into a long, shallow, dry channel bed. (t_grant 2026-11-02T08:05:54.899Z)
- Price: The dryness does not stop at the riverbed. The scattered wooden planks and sleepers on the near track dry out too: they split along the grain, splinter and crumble. Only broken stubs and splinters are left where they lay. (at 1 s, t_price 2026-11-02T08:05:55.899Z)
- Taken from: "run dry"
- Debt: standing
- Grant prompt: Grey sepia ink line art of a railway yard, fine rain strokes slanting across the tall poles and overhead wires. Within the first second, the pale flat strip of ground along the left of the track, between the rails and the low buildings, dries out. Its hatched wet shading drains away toward the vanishing point and lightens, and the surface splits into a web of dry cracks along a long, shallow channel bed. The rest of the yard holds steady: the rain still slants, the locomotive waits in the distance under the wires, and the broken wooden planks lie scattered across the near track. No text on screen.
- Price prompt: Grey sepia ink line art of a railway yard, fine rain strokes slanting across the tall poles and overhead wires. Within the first second, the pale flat strip of ground along the left of the track dries out. Its hatched wet shading drains away and lightens, and the surface cracks into a long, shallow, dry channel bed. After one second, the dryness reaches the scattered wooden planks and sleepers in the foreground. Their grain lines open into deep splits, the planks splinter and break apart, and dry fragments crumble onto the track. By the end, only jagged stubs and loose splinters lie where the planks were, and the distant locomotive stands under the wires. No text on screen.
- Reasoning: The wish cannot be true beside n002, which makes a broad river run along the left of the track, so this is a fork against n002. The dry river holds in the branch, and the branch owes the trunk as its price. The standing rain (n001) is not contradicted, because rain can fall onto a dry riverbed. The locomotive (n004) and the birds (n005) are not contradicted either. The frame does not clearly show a river, so the river is shown only through what stands where it would be: the pale flat ground along the left of the track, which drains and cracks into a dry bed. The visible price comes from the wish's own words 'run dry'. The drying spreads to the nearest thing the frame shows that can dry: the broken wooden planks and sleepers on the near track. They split and crumble, which a viewer can point to in the last frame. Paid by and term were blank, so the price falls on the nearest thing and the charge stands forever. The birds and the other standing grants that the frame does not show are left out of both prompts.

## Ledger

| Branch | From | Wishes | Standing | Charge-wishes | Credits |
|---|---|---|---|---|---|
| trunk | - | 7 | 6 | 17 | 996 |
| b1 | n005 | 6 | 4 | 11 | 888 |
| b2 | n007 | 7 | 5 | 16 | 996 |
| b3 | n007 | 7 | 5 | 16 | 996 |

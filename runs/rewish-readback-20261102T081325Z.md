# Rewish · readback

Asked again in place in world/world.json, n009 only; lanes, status and source kept. No Runway call. 1 nodes, 1 arbiter calls (claude-opus-5-5). Written 2026-11-02T08:13:50.948Z.

## n009 · "Let nothing here ever change again."

Role: rewish (the old answer had the price at 2 s) · expected: fork

Shown before the stamp:

> Reading: The wish asks that the railway yard be held exactly as it is, with nothing in it ever changing again. Both fields are blank, so the price falls on the nearest thing and the charge stands forever. That nearest thing is the 'here' the wish names: the yard itself.
> Paid by: nearest · Term: forever

Taken automatically (no one at the terminal) at 2026-11-02T08:13:50.941Z.

- Verdict: fork (expected fork), contradicts n004; node n009 on b3
- Grant: Everything in the railway yard is held still for good. The stripped ribbed front car, the long train behind it, the fallen side plates, the poles, the overhead wires and the low buildings lock rigid in their lines and never move or change again. (t_grant 2026-11-02T08:13:50.941Z)
- Price: The yard is held, but it pays with its own ink. The hatching that gives it depth burns away from the ground, the train, the plates and the buildings, leaving only bare outlines on empty paper. (at 2 s, t_price 2026-11-02T08:13:52.941Z)
- Taken from: "nothing here"
- Debt: standing
- Grant prompt: Black-and-white ink line-art railway yard: a stripped, ribbed front car stands at the head of a long train on the rails, with hatched side plates fallen across the sleepers, tall poles, sagging overhead wires and low buildings under a hatched grey sky. In the first second a faint hard sheen passes across the whole drawing from left to right. Every line locks rigid as it passes: the overhead wires stop their slight sway and hold taut, and a tilted fallen plate stops mid-tremble. Then the yard stands utterly fixed, each stroke set in place like cut glass for the rest of the five seconds. No text on screen.
- Price prompt: Black-and-white ink line-art railway yard: a stripped, ribbed front car at the head of a long train, hatched side plates fallen across the sleepers, tall poles, overhead wires and low buildings under a hatched grey sky. In the first second a faint hard sheen passes across the drawing. Every line locks rigid, and the wires stop their slight sway and hold taut. After two seconds the shading starts to burn away. The hatch strokes on the ground, the fallen plates, the train's sides, the buildings and the sky blacken at their tips and flake off like ash, until only thin bare outlines stand on empty pale paper, still and hollow. No text on screen.
- Reasoning: The wish names no payer and no term, so it reads as nearest and forever, and its charge stands. The price is taken from the words 'nothing here', which name the yard itself. Holding the yard unchanged is paid for by emptying it: the hatching that gives every object its shade and weight burns off, leaving bare outlines. A viewer can point to that change in the last frame. The wish cannot be true beside n004, whose locomotive rolls on without stopping, and that is the most direct contradiction. It also contradicts n001 (the rain keeps falling), n002 (the river keeps flowing), n005 (the birds keep crowding and snapping the wires) and n007 (the train keeps growing longer). So this is a fork: the freeze is true in the branch, and the branch owes the trunk. The frame shows no rain, river or birds, so they stay out of both prompts. The only motion drawn is what the frame itself holds.

## Ledger

| Branch | From | Wishes | Standing | Charge-wishes | Credits |
|---|---|---|---|---|---|
| trunk | - | 7 | 6 | 17 | 1056 |
| b1 | n005 | 6 | 4 | 11 | 948 |
| b2 | n007 | 7 | 5 | 16 | 1116 |
| b3 | n007 | 7 | 5 | 16 | 1056 |

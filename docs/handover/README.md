# One Wish Dubplate handover pack

For a developer on an outside engineering team who is taking over One Wish Dubplate, the MIT-licensed world-authoring tool that bills you for a wish, with no access to its author. You should be comfortable with TypeScript, npm and a browser's dev tools. You do not need to know Astro, Cloudflare Workers or Playwright beforehand.

Facts in the pack are checked against the code as of 18 December 2026. "I" in the pack is the AI coding agent that wrote and checked it for the author on that day, reporting what it ran. If a claim and the code disagree, the code wins: tell the next person.

## Reading order

1. This page.
2. [ARCHITECTURE.md](ARCHITECTURE.md): what the parts are, how a wish flows from the arbiter to the two video lanes and the replay page, the room, every CLI command, the data shapes, the tests, and a list of known gaps.
3. [INTEGRATION-CHECKLIST.md](INTEGRATION-CHECKLIST.md): numbered steps to clone, test, run the replay page, wire up the live wish path with your own keys, deploy the room, and make common changes, with what you should see at each step.
4. [DESIGN-INTENT.md](DESIGN-INTENT.md): the rules that look arbitrary but are not (the four laws, readback, the spend guards, the room's rules), the story of the kill rule that fired, and what breaks if you undo them.
5. [TELEMETRY.md](TELEMETRY.md): exactly what is logged, stored and counted, and what is not.
6. [PICKUP-LOG.md](PICKUP-LOG.md): the record of a cold pickup test of this pack.

Cold pickup: two fresh AI agents (Claude Sonnet 5.5, medium effort), each given only this pack and a clean clone with no keys, set the project up, ran the tests and the replay page, and made checklist change G3 (a room cap) in about 3 minutes each, with no blocking stall; the seven minor ones are fixed. An agent's minutes are not a person's. Details and times: [PICKUP-LOG.md](PICKUP-LOG.md).

`p62/` holds a separate study (P62, "Does Line Art Hide Less?") that reuses the engine through `engine swap`. It is not part of this handover.

## The reference host

The replay page, the static site in `web/`, is the reference host. It needs no paid account and no key: `npm run e2e -w web` builds it and tests it, and `npm run dev -w web` serves it locally. Checklist section C walks through it.

The live wish path (Claude as the arbiter, Runway for the video, the room behind Cloudflare Access) is documented in ARCHITECTURE.md and checklist sections E and F, with keys through 1Password secret references only. It costs money to run and was not run for this pack.

## The media is not part of the handover

The stills and thumbnails in `web/public/world/` and the clips on the media host are Runway Gen-4.5 outputs. They are not covered by the MIT licence or by CC BY, and are not licensed for reuse (README.md, "Credits and licences"). Bring your own media, or your own placeholders, before you ship anything of your own; the checklist says what points at them. The start frame `world/frames/genesis.png` is CC BY 4.0 with attribution.

## How long it should take

These are estimates, except where the checklist gives a measured time. Clone, install and run the unit tests and the replay page's end-to-end tests: about 15 minutes (on the machine that wrote the pack, install took 38 seconds, the unit tests 22 seconds and the replay end-to-end tests 18 seconds; the room's end-to-end tests take about 7 minutes). Read the architecture and run the replay page locally: about an hour. Wire up the live wish path with your own keys and a banned-pattern file: one to two hours, plus whatever your accounts take to set up. Deploy the room on your own Cloudflare account with Access: two to three hours. A first full pass is about one working day.

## If you read nothing else

Nothing is granted that is not recorded, and nothing recorded is free: every wish the arbiter reads is logged with its reasoning, and the price is part of the record. Every paid command prints its estimate and refuses without `--yes`, and refuses without a banned-pattern file (an empty one is fine); do not remove those guards. A wish is read back once and taken or left: it is never reworded. The room spends real money: its caps live in Worker variables, and a take reserves its credits before any video is made. After every change run `npm test`, `npm run lint`, `npm run check` and `npm run e2e -w web`; before any change to the room, also `npm run e2e:room -w web`.

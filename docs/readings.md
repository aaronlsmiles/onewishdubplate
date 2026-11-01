# Readings: our own ledger

The four laws (`laws.md`) are short. Short laws leave gaps. Each time the code had to fill a gap, we made a choice. This file keeps those choices, the way the world keeps its wishes: what we chose, what we didn't, and how to go back.

Newest last. Nothing here changes `laws.md`.

## First, how the ledger counts

Every world keeps four numbers.

- **Wishes taken.** How many wishes this world holds.
- **Charges standing.** How many prices are still being paid. A price with no end date keeps going.
- **Charge-wishes.** Every time a new wish is made, each standing charge is billed once more. This number adds those bills up.
- **Credits spent.** What the video renders really cost, in Runway credits.

A small example on the trunk:

| Wish | What it is | Charge-wishes after it |
|---|---|---|
| 1. "Let it rain." | No end date, so its charge stands | 0 (a charge never bills on its own wish) |
| 2. "Light the trains' lamps, for one night." | Has a time limit, so it is paid once (see R2) | 1 (the rain bills once) |
| 3. "Bring the birds back, for one night." | Paid once, too | 2 (the rain bills again) |

A wish that doesn't say how long counts as forever, so its charge stands too. Wishes 2 and 3 name a time limit so the example stays small.

## R1 · When a wish breaks the world, does the old price follow it? (1 Nov 2026)

**The question.** Law 3 says a wish that contradicts the world starts a new branch, and that branch "owes the trunk". Say the trunk has "Let it rain", forever. Then someone wishes "Let the rain stop". That can't be true next to the rain, so it starts a branch where the rain has stopped. Should the rain's charge keep billing on that branch?

**What we chose: no.** The branch starts by owing everything the trunk had run up so far. That is its debt. After that, a charge only bills in a world where its wish is still true. On the branch the rain has stopped, so the rain stops billing there, and the branch no longer counts it among its standing charges. Other wishes from the trunk that are still true on the branch keep billing.

**The other way.** The rain keeps billing on the branch, even though it stopped raining there. The branch would pay for the rain twice: once in what it inherited, and again with every new wish.

Continuing the example. Wish 4, "Let the rain stop", starts a branch. Its price has no end date. Then one more wish is made on the branch.

| | What we chose | The other way |
|---|---|---|
| Owed from the trunk | 2 | 2 |
| The rain, billing on the branch | 0 | 2 |
| Wish 4's own charge, on the next wish | 1 | 1 |
| **Charge-wishes on the branch** | **3** | **5** |

**How to switch back.** One rule in `engine/src/ledger.ts`: `LEDGER_RULES.contradictedCharge`. `"stop"` is what we chose; `"continue"` is the other way. Tests cover both.

## R2 · What does a time limit mean? (1 Nov 2026)

**The question.** Law 2 says that if a wish names a term, the charge ends. "Light the trains' lamps, for one night." When does it end, and is the wish still true afterwards?

**What we chose.** A wish with a time limit is paid once. It also ends at the next wish: the night is over, and the lamps go out. Because it has ended, a later wish can't contradict it, so it can never start a branch.

**The other way.** Give each term a length ("for three wishes") and bill it that many times. That would add a field to the world's record, so we left it for now.

**What the arbiter must keep straight.** "Forever" goes with a charge that stands. Any other term goes with a charge paid once. If the two don't match, the arbiter is asked once more.

## R3 · Do a branch's credits keep counting after it splits off? (1 Nov 2026)

**The question.** The words come first and the videos come later. A branch made today, before any video exists, would show 0 credits for ever if we froze its numbers at the split.

**What we chose.** Credits are counted live. A branch counts the real cost of every video in its own history: its own wishes, plus the trunk's wishes up to the split. A video made later for an early trunk wish shows on both. A trunk wish made after the split shows only on the trunk.

The same goes for every number: a branch's totals are worked out fresh from its history each time, so a choice like R1 can be switched and every branch follows.

**The other way.** Freeze the numbers at the split. The snapshot is still kept, for showing what the branch "opened owing".

## R4 · Where may a price come from? (1 Nov 2026)

**The question.** Law 2 says the price is taken from what the wish holds nearest, "never a new element". How do we check that?

**What we chose.** The arbiter must quote the words it took the price from, and the code checks two things.

1. The quote really is a quote. It appears, word for word (capitals and extra spaces aside), in the wish itself (its words, or who it says pays, or how long), or in what a standing wish was granted.
2. The quote holds at least one real word: three letters or more, not "the" or "and", and whole. "rain" inside "trains" does not count.

So for "Bring the birds back.", "the birds" passes, and "birds plus a dragon" fails: the dragon is a new element.

**The other way.** Let the arbiter judge "nearest" freely, and only read its reasons. Easier on the arbiter, but nothing would hold it to law 2.

## R5 · Can you take a wish back once it has been read to you? (1 Nov 2026)

**The question.** Law 1 says the arbiter is the witness. Before your wish is stamped, the arbiter reads it back: what it heard, who pays, for how long. Then what?

**What we chose.** You can take it. You can't reword it. One wish is one wish. The reading is there so you know what you are agreeing to, not so you can try again until the price looks cheap. If you walk away, nothing is stamped, but in the room the wish still counts against your wishes for the day.

**The other way.** Let you reword as often as you like before taking it. That is kinder, but then the price stops being a price: you would just keep asking until it was one you liked.

**How it was decided.** Round 0 ran all ten seed wishes both ways: read back first, or stamped at once with the reading kept in the log. The answers were just as good either way. The author chose read back, with no reword. "Stamped at once" is still in the code behind `--witness silent`, for comparison.

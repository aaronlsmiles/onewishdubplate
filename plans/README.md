# Animation plans (improve-animations, Phase 7 room pass, 3 Nov 2026)

| # | Plan | Severity | Depends on | Status |
|---|---|---|---|---|
| 001 | [Fade in the wishbox's new blocks](001-wishbox-state-entrances.md) | LOW | none | DONE |
| 002 | [Visitor tile hover feedback](002-tile-hover.md) | LOW | none | DONE |

Order: 001 then 002. The rest of the room's motion was audited and is right as it is: the gold take fill (640 ms, strong ease-out, transform only, once; drawn already filled after a reload or a take elsewhere), instant keyboard paths, pointer-only smooth page scroll, the opacity-only price glow.

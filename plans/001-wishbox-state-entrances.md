# 001 — Fade in the wishbox's new blocks instead of teleporting them

- **Status**: DONE
- **Commit**: 4183af4
- **Severity**: LOW
- **Category**: Missed opportunity (state change that teleports)
- **Estimated scope**: 1 file (web/src/styles/wishbox.css), ~8 lines

## Problem

The wishbox swaps whole blocks by the `hidden` attribute (web/src/islands/wishbox.ts `set()`): asking → read hides the form and shows `.wb-read`; take → shows `.wb-progress`. The compact form also unfolds `.wb-more` (Who pays, For how long, two notes) on focus or text, through CSS `:has`, and pushes the tab down about 150 px in one frame. Each appears at full opacity in one frame.

```css
/* web/src/styles/wishbox.css — current: no entrance on these */
.wb-more { display: grid; gap: 12px; min-width: 0; }
.wb-read, .wb-progress { margin-top: var(--gap); max-width: 760px; }
```

## Target

An opacity-only entrance, 160 ms, the house's strong ease-out, from `@starting-style` (no script, no height animation, no transform):

```css
.wb-more, .wb-read, .wb-progress { transition: opacity 160ms var(--ease-out); }
@starting-style { .wb-more, .wb-read, .wb-progress { opacity: 0; } }
```

Reduced motion: the global rule in web/src/styles/base.css:46-47 sets every transition to 0s, so they simply appear. Nothing to add.

## Repo conventions to follow

- Tokens in web/src/styles/tokens.css: `--ease-out: cubic-bezier(0.23, 1, 0.32, 1)`; `--fast: 160ms`. Use `var(--fast)` for the 160 ms.
- Exemplar of a transition on a state: web/src/styles/wish.css:60 (`transition: background-color var(--fast) var(--ease)`).

## Steps

1. In web/src/styles/wishbox.css, after the `.wb-read, .wb-progress { … }` rule, add:
   `.wb-more, .wb-read, .wb-progress { transition: opacity var(--fast) var(--ease-out); }`
   `@starting-style { .wb-more, .wb-read, .wb-progress { opacity: 0; } }`

## Boundaries

- Do NOT animate height, margin or transform. Do NOT touch `.wb-take` (the one gold animation) or the islands.
- Do NOT add a fade to `.wb-form` leaving (exits stay instant).

## Verification

- **Mechanical**: `npm run check` 0 errors; `npm run e2e:room` green (the flow tests assert states, not opacity).
- **Feel check**: local room (tools/room-shot.ts harness or `npm run e2e:room` screenshots): focus the wish field and see the extra fields fade in, not pop; ask for a reading and see the reading fade in. Under reduced motion they appear at once.

# 002 — Give a visitor tile hover feedback

- **Status**: DONE
- **Commit**: 4183af4
- **Severity**: LOW
- **Category**: Feedback (accessibility gating)
- **Estimated scope**: 1 file (web/src/styles/tab.css), 1 line

## Problem

Canonical wishes show hover by inking their frame (web/src/styles/tab.css: `@media (hover: hover) and (pointer: fine) { .tab-svg .node:hover .frame { stroke: var(--text); } }`). A visitor tile's frame is already ink (`.tab-svg .node--tile .frame { stroke: var(--text); stroke-width: 1.5; }`), so hovering a tile changes nothing.

## Target

Within the same hover-gated media query, a ready tile that is not selected fills with the raised grey on hover:

```css
@media (hover: hover) and (pointer: fine) { .tab-svg .node--tile[aria-pressed="false"]:hover .tile:not(.is-pending) { fill: var(--raised); } }
```

No transition (SVG fills here do not transition today; the tab's hovers are instant).

## Steps

1. Add the rule above to web/src/styles/tab.css, beside the visitor-tile rules at the end of the file.

## Boundaries

- Do NOT change the selected (solid) or pending (dashed) tiles. Do NOT add motion.

## Verification

- **Mechanical**: `npm run check` 0 errors.
- **Feel check**: hover a ready visitor tile at 1440 in the local room: it greys; the selected tile stays solid; on a phone nothing changes on tap.

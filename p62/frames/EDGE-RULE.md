# P62 edge rule (frozen 5 Dec 2026)

**What it decides.** A first frame for a high-detail arm (Hd, painted; Hp, photographic) counts as "the same yard" only if it keeps est-line-2's edges where est-line-2 has them. Every candidate is judged by this rule: local renders, Nano Banana 2.1 stills, and the Midjourney Retexture jobs from Aaron's sitting. The rule was frozen before any candidate existed. It changes only by a logged amendment in `docs/p62-calls.md` (hub), never after a candidate has been seen.

**Tool.** `p62/tools/edge_recall.py`, version 1.2.

## The rule

| Quantity | Frozen value |
|---|---|
| Comparison grid | 1344 × 768 (est-line-2's own size); a candidate is resized there with Lanczos |
| Line extractor | AnimeLineArt `netG.pth` through `custom_controlnet_aux` (comfyui_controlnet_aux `e8b689a`), detect resolution 1024, Otsu threshold per map. This is StillDrawn's inkstab extractor; the model was trained to pull line art out of coloured, painted illustration |
| Tolerance *t* | 3 px |
| Margin | 11 px (shift plus *t*); reference pixels nearer the border are left out |
| Recall | share of est-line-2's line pixels with a candidate line pixel within *t* |
| Shifted recall | mean recall with the candidate's line map rolled 8 px left, right, up and down (wrapping): what its density finds by chance |
| Alignment | (recall − shifted recall) / (1 − shifted recall): chance-corrected recall |
| **Pass** | **recall ≥ 0.80 and alignment ≥ 0.50, with shifted recall below 0.99** |
| Too dense to tell | shifted recall ≥ 0.99. This counts as a fail: the map is so full of lines that fewer than about 1,500 of est-line-2's roughly 148,000 interior line pixels are left to tell aligned from lucky, and alignment then swings by about ±0.2 |

**Why one-way.** The high-detail arms are meant to add texture. A symmetric score would count that detail as error.

**Why alignment.** One-way recall alone rewards any busy image: texture alone at line density 0.30 scores recall 0.98. Alignment asks how much of that recall survives once chance is taken out.

**Why wrap and margin.** An earlier draft used a zero-filled shift and no margin. Near saturation, the empty border band was the whole denominator, and texture alone at density 0.45 passed. Version 1.2 fixes this; the earlier draft judged no candidate.

## Calibration (`edge-rule-calibration.json`)

Reference line density 0.152. The calibration panels are released StillDrawn panels (CC BY). Texture is a seeded field of short strokes added to the line map, standing in for a busy painting.

| Row | What it stands for | Recall | Shifted | Alignment | Verdict |
|---|---|---|---|---|---|
| self, re-drawn at 0.75 scale | a faithful re-render | 0.975 | 0.789 | 0.882 | pass |
| self, 2 px off both ways | small registration error | 1.000 | 0.813 | 1.000 | pass |
| self, 3 px off both ways | error at the tolerance | 0.941 | 0.807 | 0.695 | pass |
| self, 4 px off both ways | edges out of place | 0.837 | 0.781 | 0.253 | fail |
| self + texture (density 0.31) | faithful and busy | 1.000 | 0.982 | 1.000 | pass |
| left half of self only | half the yard missing | 0.462 | 0.371 | 0.145 | fail |
| left half + texture (0.24) | half missing, hidden by texture | 0.948 | 0.939 | 0.154 | fail |
| texture only (0.18) | busy, no yard | 0.905 | 0.903 | 0.015 | fail |
| texture only (0.30) | busier, no yard | 0.984 | 0.985 | −0.028 | fail |
| self + texture (0.41 and 0.54) | faithful but very busy | 1.000 | ≥ 0.997 | 1.000 | too dense to tell |
| six other panels | a different picture | 0.34–0.67 | 0.35–0.67 | −0.009 to 0.007 | fail |
| six other panels + texture (0.30) | a different picture, busy | ≥ 0.989 | ≥ 0.990 | −0.061 to −0.022 | fail or too dense |
| self, blurred 1.5 px | a soft re-render | 0.286 | 0.212 | 0.095 | fail |

**Reading the pass marks.**
- **Recall 0.80** sits below a faithful re-render (0.975) and above every unrelated panel without texture (at most 0.67).
- **Alignment 0.50** sits below every faithful row (0.695 and up) and above every unfaithful one: 4 px off (0.253), half the yard (0.145–0.154), and texture or other panels (0.015 or less).
- The 3-px row passing and the 4-px row failing matches *t* = 3: an edge counts as in place within the tolerance and not beyond it.

## Limits, written before any candidate

- **A soft frame fails.** Blurring est-line-2 by 1.5 px cuts its line map to 0.025 density, and it fails. A painted candidate with soft edges may do the same. That is the rule working: an arm meant to keep the yard's edges has to keep them crisp enough to find.
- **A very busy frame fails as too dense to tell.** Faithful texture at total line density 0.41 lands there. How dense real painted and photographic candidates come out under this extractor is not yet known. Phase 2 reports line density for every candidate.
- **If an arm has no candidate that passes, the arm is dropped before registration and the drop is recorded** (plan, Phase 2). The answer is another seed or route within the plan's routes, never a looser rule.
- The rule says nothing about whether a frame looks good. Aaron picks among passing frames.

## Run it

```bash
STILLDRAWN_CONTROLNET_AUX_SRC=~/tools/ComfyUI/custom_nodes/comfyui_controlnet_aux/src \
  ~/tools/ComfyUI/.venv/bin/python p62/tools/edge_recall.py CANDIDATE.png [...] \
  --ref ~/projects/stilldrawn/dataset/panels/est-line-2.png --json p62/frames/edge-check-<date>.json
```

## Hashes at freezing (sha256)

| File | sha256 |
|---|---|
| `p62/tools/edge_recall.py` (1.2) | `b6b89be3a028a95c34eac31025ddd1debf302f9b46ee5e9b0aa99bb9d6d261ff` |
| `p62/frames/edge-rule-calibration.json` | `b7d66015fabd038d23ce76964fde6a311d3c85605426007f18eb3339e3972bf3` |
| est-line-2.png (StillDrawn release) | `31c75901f3167c44cd9850bd210c84e2692583b66c409750483c6a007d6b8b95` |
| AnimeLineArt `netG.pth` | `ccabdcc3f5cf3c07cf65d58776acb21df7dfda825cdc70c9766a93fd62bfc488` |

The commit that adds this file to P02's repo is the freeze record. Its hash goes in `docs/p62-calls.md` call 16.

"""Compose the two counter briefs from their parts: head, then core, then the pointer to the examples.

    python3 compose.py            (run in this folder; rewrites glance-brief.md and inspect-brief.md)

The briefs are what the counters read and what the registration hashes. Edit a head or core.md,
never a composed brief, then run this.
"""
import pathlib

HERE = pathlib.Path(__file__).parent
TAIL = (
    "\n## Worked examples\n\nThe folder `examples` beside this brief holds two worked examples: "
    "`examples/examples.md` and the images it names. Read them after this brief and before `items.md`.\n"
)

core = (HERE / "core.md").read_text()
for mode in ("glance", "inspect"):
    head = (HERE / f"head-{mode}.md").read_text()
    (HERE / f"{mode}-brief.md").write_text(head.rstrip("\n") + "\n\n" + core.rstrip("\n") + "\n" + TAIL)

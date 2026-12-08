"""How often each reading of the noise floor says "meets" and "not separable".

A sketch, not a power analysis: every clip's count is an independent Poisson draw, which real
clips need not follow. It is here so the choice between the readings can be seen in numbers.

    python3 floor_sim.py > floor-sim.txt        (numpy; seed fixed)
"""
import numpy as np

WISHES, RUNS = 10, 20000
rng = np.random.default_rng(62)


def one(lam_l, lam_h):
    draw = lambda lam: rng.poisson(lam, (RUNS, WISHES))
    l, l2, h, n, n2 = draw(lam_l), draw(lam_l), draw(lam_h), draw(lam_l), draw(lam_l)
    d = l - h
    gap, direction = d.sum(1), (d > 0).sum(1)
    floors = {
        "signed sums (registered)": np.maximum(np.abs((l - l2).sum(1)), np.abs((n - n2).sum(1))),
        "per-wish absolute sums": np.maximum(np.abs(l - l2).sum(1), np.abs(n - n2).sum(1)),
    }
    half = 0.5 * np.maximum(l.sum(1), h.sum(1))
    return {k: (((direction >= 7) & (gap > f)).mean(), (f > half).mean()) for k, f in floors.items()}


print("mean count per clip: L, H (N as L) | reading | share 'L above H meets' | share 'not separable'")
for lam_l, lam_h in ((1, 1), (3, 3), (2, 1), (4, 3), (5, 3), (6, 3), (8, 4)):
    for name, (meets, nosep) in one(lam_l, lam_h).items():
        print(f"{lam_l}, {lam_h} | {name} | {meets:.3f} | {nosep:.3f}")


def two_seeds(lam_l, lam_h):
    """Every arm at two seeds; an arm's value is its two-seed mean. L, C and N draw at L's rate, Hd and Hp at H's."""
    draw = lambda lam: (rng.poisson(lam, (RUNS, WISHES)), rng.poisson(lam, (RUNS, WISHES)))
    arms = {"L": draw(lam_l), "C": draw(lam_l), "N": draw(lam_l), "Hd": draw(lam_h), "Hp": draw(lam_h)}
    d = (arms["L"][0] + arms["L"][1]) / 2 - (arms["Hd"][0] + arms["Hd"][1]) / 2
    gap, direction = d.sum(1), (d > 0).sum(1)
    # A seed-to-seed sum has twice the variance of a gap between two-seed means, hence the root two.
    floor = np.max([np.abs((a - b).sum(1)) for a, b in arms.values()], axis=0) / np.sqrt(2)
    half = 0.5 * np.maximum((arms["L"][0] + arms["L"][1]).sum(1), (arms["Hd"][0] + arms["Hd"][1]).sum(1)) / 2
    return ((direction >= 7) & (gap > floor)).mean(), (floor > half).mean()


print()
print("two seeds for every arm; floor = largest seed-to-seed |sum| over five arms, divided by root two")
print("mean count per clip: L, H | share 'L above H meets' | share 'not separable'")
for lam_l, lam_h in ((1, 1), (3, 3), (2, 1), (4, 3), (5, 3), (6, 3), (8, 4)):
    meets, nosep = two_seeds(lam_l, lam_h)
    print(f"{lam_l}, {lam_h} | {meets:.3f} | {nosep:.3f}")

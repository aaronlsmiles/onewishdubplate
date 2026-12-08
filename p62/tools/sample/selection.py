"""Which clips Aaron sees: four per arm, each wish twice, chosen from the seed's streams."""
from pack import streams

MAIN_ARMS = ["L", "Hd", "Hp", "C", "N"]


class Refused(Exception):
    pass


def choose(clips, seed, arms="main", count=None, first_seeds=None):
    if arms == "cal":
        pool = [c for c in clips if c["arm"] == "cal"]
        order = streams.shuffled(sorted(pool, key=lambda c: c["id"]), seed, "cal")
        return order[:count] if count else order
    if arms != "main":
        raise Refused(f"unknown arm set {arms}")
    wishes = sorted({c["wish_id"] for c in clips if c["arm"] in MAIN_ARMS})
    if len(wishes) != 10:
        raise Refused(f"the main sample needs ten wishes, found {len(wishes)}")
    pick = {}
    for w in wishes:
        for a in MAIN_ARMS:
            cands = [c for c in clips if c["arm"] == a and c["wish_id"] == w]
            if first_seeds:
                cands = [c for c in cands if c["seed"] == first_seeds[w]]
            if not cands:
                raise Refused(f"no first-seed clip for arm {a}, wish {w}")
            pick[(a, w)] = min(cands, key=lambda c: c["seed"])
    order = streams.shuffled(wishes, seed, "wishes")
    slots = order + order
    arm_order = streams.shuffled(MAIN_ARMS, seed, "arms")
    return [pick[(arm, w)] for k, arm in enumerate(arm_order) for w in slots[4 * k:4 * k + 4]]

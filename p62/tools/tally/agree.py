"""Agreement between two counters, no key needed."""
from . import measures


def alpha_interval(pairs):
    """Krippendorff's alpha, interval data, two coders, no gaps; None when the values never vary."""
    n = 2 * len(pairs)
    if n < 2:
        return None
    d_o = sum(2 * (a - b) ** 2 for a, b in pairs) / n
    vals = [v for p in pairs for v in p]
    s, s2 = sum(vals), sum(v * v for v in vals)
    d_e = (2 * n * s2 - 2 * s * s) / (n * (n - 1))
    if d_e == 0:
        return None
    return 1 - d_o / d_e


def stats(pairs):
    """Equal share, within-1 share and mean signed difference (a minus b) of paired counts."""
    n = len(pairs)
    if not n:
        return {"n": 0, "equal": None, "within_1": None, "mean_diff": None}
    return {"n": n, "equal": sum(a == b for a, b in pairs) / n,
            "within_1": sum(abs(a - b) <= 1 for a, b in pairs) / n,
            "mean_diff": sum(a - b for a, b in pairs) / n}


CATEGORICAL = ("colour", "guides", "camera", "grant_shown", "price_shown")


def compare(a, b, mode):
    """a, b: dict code -> clip answer. Rows cover the codes both answered."""
    codes = sorted(set(a) & set(b))
    primary = "M1" if mode == "inspect" else "M2"
    rows = []
    for c in codes:
        ar, br = measures.added_removed(a[c]), measures.added_removed(b[c])
        al, bl = measures.altered(a[c]), measures.altered(b[c])
        rows.append({"code": c, primary + "_a": ar, primary + "_b": br, primary + "_diff": ar - br,
                     "M3_a": al, "M3_b": bl, "M3_diff": al - bl,
                     "transient_a": a[c]["transient"], "transient_b": b[c]["transient"],
                     "transient_diff": a[c]["transient"] - b[c]["transient"]})
    p_pairs = [(r[primary + "_a"], r[primary + "_b"]) for r in rows]
    m3_pairs = [(r["M3_a"], r["M3_b"]) for r in rows]
    t_pairs = [(r["transient_a"], r["transient_b"]) for r in rows]
    out = {"mode": mode, "codes": len(codes), "rows": rows,
           primary: {**stats(p_pairs), "alpha": alpha_interval(p_pairs)},
           "M3": {**stats(m3_pairs), "alpha": alpha_interval(m3_pairs)},
           "transient": {**stats(t_pairs), "alpha": alpha_interval(t_pairs)},
           "match": {k: (sum(a[c][k] == b[c][k] for c in codes) / len(codes) if codes else None)
                     for k in CATEGORICAL}}
    return out

"""Seeded draws from a sha256 counter stream, so a result never depends on the Python version."""
import hashlib

ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789"
CODE_LEN = 4


def block(seed, label, i):
    return hashlib.sha256(f"{seed}:{label}:{i}".encode()).digest()


def below(seed, label, i, n):
    return int.from_bytes(block(seed, label, i)[:8], "big") % n


def shuffled(items, seed, label):
    out = list(items)
    for i in range(len(out) - 1, 0, -1):
        j = below(seed, label, len(out) - 1 - i, i + 1)
        out[i], out[j] = out[j], out[i]
    return out


def draw_code(seed, prefix, k, used):
    """The k-th code for a stage. The four characters are never reused across stages, so a code can't be matched by its tail."""
    label = f"{prefix}:code"
    i = 0
    while True:
        n = int.from_bytes(block(seed, label, f"{k}.{i}")[:8], "big") % (len(ALPHABET) ** CODE_LEN)
        tail = ""
        for _ in range(CODE_LEN):
            n, r = divmod(n, len(ALPHABET))
            tail += ALPHABET[r]
        if tail not in used:
            used.add(tail)
            return f"{prefix}-{tail}"
        i += 1

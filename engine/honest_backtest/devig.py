"""De-vig, behind ONE function so the other lane's engine/fair/devig.py can replace it (set `DEVIG`).

TEMPORARY: a minimal Shin (1993) implementation, test-covered. Swap by pointing `DEVIG` at the shared one.
"""
import math


def shin(decimal_odds):
    """Fair probabilities from one book's decimal odds (Shin's insider-trading model). Returns (probs, z)."""
    pi = [1.0 / o for o in decimal_odds]
    book = sum(pi)
    n = len(pi)
    if book <= 1.0 + 1e-12:                       # no margin: nothing to remove
        return [x / book for x in pi], 0.0

    def probs(z):
        return [(math.sqrt(z * z + 4 * (1 - z) * x * x / book) - z) / (2 * (1 - z)) for x in pi]

    lo, hi = 0.0, 0.4
    for _ in range(100):
        mid = (lo + hi) / 2
        if sum(probs(mid)) > 1:
            lo = mid
        else:
            hi = mid
    z = (lo + hi) / 2
    p = probs(z)
    s = sum(p)
    return [x / s for x in p], z


def power(decimal_odds):
    """Power method cross-check: p_i = pi_i ** k with sum 1."""
    pi = [1.0 / o for o in decimal_odds]
    lo, hi = 1.0, 20.0
    for _ in range(100):
        mid = (lo + hi) / 2
        if sum(x ** mid for x in pi) > 1:
            lo = mid
        else:
            hi = mid
    k = (lo + hi) / 2
    p = [x ** k for x in pi]
    s = sum(p)
    return [x / s for x in p], k


DEVIG = shin

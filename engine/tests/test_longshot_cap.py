"""Owner, Dec 1 2026: no impossible curves, and the model stays near the market on long shots (Celta at 4.8c read 29%)."""
import numpy as np

from engine.config import Config
from engine.model import Model, basis, cap_longshots, monotone, sigmoid

CFG = Config(prior_strength=40, min_node_neff=40, min_node_events=25, flag_confidence_z=1.28)
# soccer moneyline, 168 h before the game, as fitted on Dec 1: 5c -> 28%, 20c -> 17% (cheaper wins more: impossible)
BAD = np.array([0.0, -0.35, 0.3, 0.8, 0.2])
GOOD = np.array([0.0, 1.0, 0.0, 0.0, 0.0])


def node(theta):
    return dict(theta=np.array(theta), cov=np.eye(5) * 1e-4, n=1000, neff=500.0, events=100, deff=1.0)


def test_monotone():
    assert monotone(GOOD)
    assert not monotone(BAD)
    p = np.arange(0.05, 0.96, 0.05)
    assert (np.diff(sigmoid(basis(p) @ BAD)) < 0).any()   # BAD really is the impossible shape


def test_cap_keeps_a_long_shot_near_its_price_and_keeps_order():
    p = np.array([0.048, 0.10, 0.20, 0.50, 0.88])
    q = cap_longshots(np.array([0.29, 0.30, 0.10, 0.90, 0.99]), p)
    assert q[0] <= 0.048 * 1.35 + 1e-9                     # Celta: 6.5% at most, never 29%
    assert np.allclose(q[1:], [0.135, 0.13, 0.675, 0.922])
    p = np.linspace(0.01, 0.99, 99)
    for raw in (sigmoid(basis(p) @ GOOD) * 0 + 0.99, sigmoid(basis(p) @ np.array([0.0, 3.0, 0, 0, 0]))):
        assert (np.diff(cap_longshots(raw, p)) >= -1e-12).all()   # a monotone curve stays monotone
    assert (cap_longshots(np.full(3, 0.9), np.array([0.1, 0.2, 0.3]), {}) == 0.9).all()   # {} turns it off


def test_a_bad_node_falls_back_to_its_parent_and_the_cap_applies():
    m = Model(CFG, {"cat": ["sports"], "niche": ["soccer"], "mt": ["moneyline"]}, 60)
    m.nodes[("all", 168)] = node(GOOD)
    m.nodes[("cat", 168, 0)] = node(GOOD)
    m.nodes[("nmt", 168, 0, 0)] = node(BAD)
    q, lo, key, _ = m.predict(np.array([0.048]), 168, 0, 0, 0)
    assert key == ("cat", 168, 0)
    assert abs(q[0] - 0.048) < 1e-3 and lo[0] <= q[0]
    m.nodes[("cat", 168, 0)] = node(np.array([3.0, 1.0, 0, 0, 0]))   # a monotone node that still overrates everything
    q, lo, _, _ = m.predict(np.array([0.048]), 168, 0, 0, 0)
    assert q[0] <= 0.048 * 1.35 + 1e-9 and lo[0] <= q[0]

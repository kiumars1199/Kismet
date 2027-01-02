"""TEMPORARY team + date matcher for Kalshi soccer moneyline markets <-> football-data fixtures.

Replace with engine/match/ (lane t-fv1-odds-matcher) when it is merged. Deliberately simple: the league (series -> division) and the
date (+-1 day) are known, so only a handful of fixtures compete; the pair of teams must beat the runner-up clearly.
"""
import re
import unicodedata
from datetime import datetime, timedelta, timezone
from difflib import SequenceMatcher

STOP = {"fc", "afc", "cf", "sc", "ac", "as", "sv", "fk", "bk", "if", "ssc", "us", "the", "de", "calcio", "1", "04", "05", "96", "98"}
ALIAS = {"ath": "atletico", "atl": "atletico", "spurs": "tottenham", "wolves": "wolverhampton", "psg": "paris saint germain",
         "inter": "internazionale", "sociedad": "real sociedad", "betis": "real betis", "gladbach": "monchengladbach",
         "mgladbach": "monchengladbach", "nottm": "nottingham", "nott": "nottingham"}


def norm_tokens(name):
    s = unicodedata.normalize("NFKD", name or "").encode("ascii", "ignore").decode().lower()
    s = s.replace("&", " and ").replace("'", "")
    toks = [t for t in re.findall(r"[a-z0-9]+", s) if t not in STOP]
    return [ALIAS.get(t, t) for t in toks]


def _tok_match(a, b):
    return a == b or (len(a) >= 3 and b.startswith(a)) or (len(b) >= 3 and a.startswith(b))


def sim(a, b):
    ta, tb = norm_tokens(a), norm_tokens(b)
    if not ta or not tb:
        return 0.0
    if ta == tb:
        return 1.0
    short, long_ = (ta, tb) if len(ta) <= len(tb) else (tb, ta)
    if all(any(_tok_match(x, y) for y in long_) for x in short):
        return 0.9
    return SequenceMatcher(None, " ".join(ta), " ".join(tb)).ratio()


def ticker_date(event_ticker):
    """KXEPLGAME-25AUG16ARSMCI -> 2025-08-16 (UTC midnight epoch), or None."""
    m = re.search(r"-(\d{2})([A-Z]{3})(\d{2})", event_ticker or "")
    if not m:
        return None
    try:
        d = datetime.strptime(f"20{m.group(1)} {m.group(2)} {m.group(3)}", "%Y %b %d")
    except ValueError:
        return None
    return int(d.replace(tzinfo=timezone.utc).timestamp())


def kalshi_teams(rules_primary):
    """('Hull City', 'Tottenham') from a market's rules text, or None."""
    m = re.search(r"(?:wins|result of) the (.+?) vs\.? (.+?) professional", rules_primary or "")
    return (m.group(1).strip(), m.group(2).strip()) if m else None


def match_fixture(teams, date_ts, fixtures, min_sim=0.6, margin=0.15):
    """The fixture whose (home, away) best matches `teams` (either order) within +-1 day, or None. -> (fixture, teams_swapped)."""
    cands = []
    for f in fixtures:
        if abs(f.start_ts - date_ts - 12 * 3600) > 36 * 3600:
            continue
        straight = min(sim(teams[0], f.home), sim(teams[1], f.away))
        swapped = min(sim(teams[0], f.away), sim(teams[1], f.home))
        cands.append((max(straight, swapped), swapped > straight, f))
    cands.sort(key=lambda x: -x[0])
    if not cands or cands[0][0] < min_sim:
        return None
    if len(cands) > 1 and cands[0][0] - cands[1][0] < margin and cands[1][0] >= min_sim:
        return None
    return cands[0][2], cands[0][1]


def outcome_of(yes_sub_title, fixture):
    """'home' | 'draw' | 'away' for a Kalshi yes label, or None."""
    if (yes_sub_title or "").strip().lower() in ("tie", "draw"):
        return "draw"
    h, a = sim(yes_sub_title, fixture.home), sim(yes_sub_title, fixture.away)
    if max(h, a) < 0.6 or abs(h - a) < 0.15:
        return None
    return "home" if h > a else "away"

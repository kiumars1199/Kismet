"""Team-name matching across venues and bookmakers.

Pattern (not code) reused from open-source Kalshi/Polymarket arbitrage and odds-aggregator matchers: a small alias table,
name normalisation (case, accents, punctuation, club-form words), token containment (Kalshi writes "Indiana", Polymarket
"Pacers", the book "Indiana Pacers") and a fuzzy ratio as the last resort, always tied to a kick-off time window and to
BOTH teams of the fixture. rapidfuzz does the fuzzy ratio. Precision over recall: a doubtful name is left unmatched.
"""
from __future__ import annotations

import re
import unicodedata

from rapidfuzz import fuzz

# words that carry no identity
NOISE = {"fc", "afc", "cf", "sc", "ac", "fk", "sk", "bk", "ssc", "as", "ss", "us", "club", "de", "the", "calcio", "sv",
         "cd", "ud", "rc", "rcd", "vfb", "vfl", "tsg", "fsv", "1", "bsc", "if", "fk", "og", "ogc", "sd", "ca"}
# whole-name or token aliases, applied after normalisation (left side is replaced by the right)
TOKEN_ALIAS = {"man": "manchester", "utd": "united", "spurs": "tottenham", "wolves": "wolverhampton", "nott": "nottingham",
               "nottm": "nottingham", "psg": "paris", "gladbach": "monchengladbach",
               "la": "los angeles", "ny": "new york", "sf": "san francisco", "tb": "tampa bay", "gs": "golden state",
               "sixers": "76ers", "habs": "canadiens"}
NAME_ALIAS = {"real sociedad de futbol": "real sociedad", "la clippers": "los angeles clippers", "la lakers": "los angeles lakers",
              "la rams": "los angeles rams", "la chargers": "los angeles chargers", "la kings": "los angeles kings",
              "los angeles fc": "lafc", "la galaxy": "los angeles galaxy", "manchester city": "manchester city", "paris saint germain": "paris", "psg": "paris",
              "athletic club": "athletic bilbao", "athletic": "athletic bilbao", "real betis balompie": "real betis",
              "brighton and hove albion": "brighton", "brighton hove albion": "brighton", "tottenham hotspur": "tottenham",
              "wolverhampton wanderers": "wolverhampton", "newcastle united": "newcastle", "west ham united": "west ham",
              "leeds united": "leeds", "leicester city": "leicester", "norwich city": "norwich", "hull city": "hull",
              "coventry city": "coventry", "ipswich town": "ipswich", "stoke city": "stoke", "swansea city": "swansea",
              "bayern munchen": "bayern munich", "fc bayern munchen": "bayern munich", "inter milan": "internazionale",
              "internazionale milano": "internazionale", "ac milan": "milan", "borussia monchengladbach": "monchengladbach",
              "borussia dortmund": "dortmund", "bayer leverkusen": "leverkusen", "rb leipzig": "leipzig", "rasenballsport leipzig": "leipzig",
              "eintracht frankfurt": "frankfurt", "sc freiburg": "freiburg", "tsg hoffenheim": "hoffenheim", "1 fsv mainz 05": "mainz",
              "mainz 05": "mainz", "vfl wolfsburg": "wolfsburg", "vfb stuttgart": "stuttgart", "fc koln": "koln", "1 fc koln": "koln",
              "cologne": "koln", "bayern": "bayern munich"}
AMBIGUOUS_CITIES = {frozenset({"los", "angeles"}), frozenset({"new", "york"})}   # two NBA/NHL/NFL teams share these: need the nickname


def normalize(name: str) -> str:
    s = unicodedata.normalize("NFKD", name or "").encode("ascii", "ignore").decode().lower()
    s = s.replace("&", " and ").replace("'", "").replace(".", " ")
    s = re.sub(r"[^a-z0-9 ]+", " ", s)
    s = re.sub(r"\s+", " ", s).strip()
    return NAME_ALIAS.get(s, s)


def tokens(name: str) -> frozenset[str]:
    n = normalize(name)
    n = NAME_ALIAS.get(n, n)
    out: list[str] = []
    for t in n.split():
        if t in NOISE:
            continue
        out += TOKEN_ALIAS.get(t, t).split()
    return frozenset(out)


def _city_initial(name: str):
    """Kalshi tells two teams of one city apart by one letter: "Los Angeles C", "New York R". -> (city tokens, letter)."""
    parts = normalize(name).split()
    if len(parts) >= 2 and len(parts[-1]) == 1 and parts[-1].isalpha():
        return tokens(" ".join(parts[:-1])), parts[-1]
    return None


def team_score(a: str, b: str) -> float:
    """0..1 that two names are the same team. 1.0 identical tokens, .95 one name's tokens inside the other's, else fuzzy."""
    for x, y in ((a, b), (b, a)):
        ci = _city_initial(x)
        if ci:
            city, letter = ci
            ty = tokens(y)
            return 0.95 if city <= ty and any(t.startswith(letter) for t in ty - city) else 0.0
    ta, tb = tokens(a), tokens(b)
    if not ta or not tb:
        return 0.0
    if ta == tb:
        return 1.0
    small, big = (ta, tb) if len(ta) <= len(tb) else (tb, ta)
    if small <= big:
        if small in AMBIGUOUS_CITIES:
            return 0.5       # "Los Angeles" fits two teams: never enough on its own
        return 0.95 if any(len(t) >= 3 for t in small) else 0.0
    r = fuzz.token_sort_ratio(" ".join(sorted(ta)), " ".join(sorted(tb))) / 100
    return r * 0.92 if r >= 0.88 else 0.0

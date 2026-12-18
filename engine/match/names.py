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
               "sixers": "76ers", "habs": "canadiens",
               "st": "state"}   # college: Kalshi "Ohio St." vs the book "Ohio State Buckeyes"; both sides alias alike, so "St Louis" still equals "St. Louis"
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


_MARKER = re.compile(r"\bwomen'?s?\b|\bw\b|\bu-?\d{2}\b|\([A-Za-z]{2,5}\)", re.I)


def marker(name: str) -> bool:
    """A women's, youth or disambiguation marker: "Arsenal Women", "Arsenal W", "Brazil U20", "Miami (OH)"."""
    return bool(_MARKER.search(name or ""))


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
    """0..1 that two names are the same team. 1.0 identical tokens, .95 one name's tokens inside the other's, else fuzzy.
    0 when exactly one name carries a women's, youth or "(XX)" marker (a different team that shares the rest of the name)."""
    if marker(a) != marker(b):
        return 0.0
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


# --- US leagues: city <-> nickname (M3). Kalshi writes "Indiana" or "Los Angeles C", Polymarket "Pacers". Per league, because
# a city is shared across leagues (Dallas: Mavericks, Cowboys, Stars) and only the league tells which team is meant.
_US = {
    "nba": "Atlanta Hawks|Boston Celtics|Brooklyn Nets|Charlotte Hornets|Chicago Bulls|Cleveland Cavaliers|Dallas Mavericks|"
           "Denver Nuggets|Detroit Pistons|Golden State Warriors|Houston Rockets|Indiana Pacers|Los Angeles Clippers|"
           "Los Angeles Lakers|Memphis Grizzlies|Miami Heat|Milwaukee Bucks|Minnesota Timberwolves|New Orleans Pelicans|"
           "New York Knicks|Oklahoma City Thunder|Orlando Magic|Philadelphia 76ers|Phoenix Suns|Portland Trail Blazers|"
           "Sacramento Kings|San Antonio Spurs|Toronto Raptors|Utah Jazz|Washington Wizards",
    "nfl": "Arizona Cardinals|Atlanta Falcons|Baltimore Ravens|Buffalo Bills|Carolina Panthers|Chicago Bears|Cincinnati Bengals|"
           "Cleveland Browns|Dallas Cowboys|Denver Broncos|Detroit Lions|Green Bay Packers|Houston Texans|Indianapolis Colts|"
           "Jacksonville Jaguars|Kansas City Chiefs|Las Vegas Raiders|Los Angeles Chargers|Los Angeles Rams|Miami Dolphins|"
           "Minnesota Vikings|New England Patriots|New Orleans Saints|New York Giants|New York Jets|Philadelphia Eagles|"
           "Pittsburgh Steelers|San Francisco 49ers|Seattle Seahawks|Tampa Bay Buccaneers|Tennessee Titans|Washington Commanders",
    "nhl": "Anaheim Ducks|Boston Bruins|Buffalo Sabres|Calgary Flames|Carolina Hurricanes|Chicago Blackhawks|Colorado Avalanche|"
           "Columbus Blue Jackets|Dallas Stars|Detroit Red Wings|Edmonton Oilers|Florida Panthers|Los Angeles Kings|Minnesota Wild|"
           "Montreal Canadiens|Nashville Predators|New Jersey Devils|New York Islanders|New York Rangers|Ottawa Senators|"
           "Philadelphia Flyers|Pittsburgh Penguins|San Jose Sharks|Seattle Kraken|St Louis Blues|Tampa Bay Lightning|"
           "Toronto Maple Leafs|Utah Mammoth|Vancouver Canucks|Vegas Golden Knights|Washington Capitals|Winnipeg Jets",
}
_CITY_FIRST = ("los angeles", "new york", "san francisco", "tampa bay", "golden state", "las vegas", "new england", "new orleans",
               "new jersey", "san antonio", "san jose", "oklahoma city", "kansas city", "green bay", "st louis", "portland trail")
_NICK_ALIAS = {"blazers": "trail blazers", "sixers": "76ers", "niners": "49ers", "habs": "canadiens", "bolts": "lightning",
               "leafs": "maple leafs", "knights": "golden knights", "jackets": "blue jackets", "wings": "red wings"}


def _split_team(full: str) -> tuple[str, str]:
    n = normalize(full)
    for c in sorted(_CITY_FIRST, key=len, reverse=True):
        if n.startswith(c + " "):
            city = "portland" if c == "portland trail" else c
            return city, n[len(city) + 1:]
    city, _, nick = n.partition(" ")
    return city, nick


_TEAMS: dict[str, list[tuple[str, str]]] = {lg: [_split_team(t) for t in v.split("|")] for lg, v in _US.items()}


def us_team(name: str, sport: str) -> str | None:
    """The one NBA/NFL/NHL team a venue's wording names ("Indiana", "Pacers", "Indiana Pacers", "Los Angeles C", "LA Clippers"),
    as "city nickname"; None when the league has no table or the wording fits zero or several teams."""
    teams = _TEAMS.get(sport)
    if not teams:
        return None
    n = normalize(name)
    if n.startswith("la ") or n.startswith("ny "):
        n = ("los angeles " if n[:2] == "la" else "new york ") + n[3:]
    parts = n.split()
    if parts and parts[-1] in _NICK_ALIAS and not n.endswith(_NICK_ALIAS[parts[-1]]):
        n = " ".join(parts[:-1] + [_NICK_ALIAS[parts[-1]]])
    hits = [(c, k) for c, k in teams if n in (f"{c} {k}", k, c) or n.endswith(" " + k) and n[:-len(k) - 1] in (c, "")]
    if not hits:   # Kalshi's one-letter form for a city with two teams: "Los Angeles C", "New York R"
        parts = n.split()
        if len(parts) >= 2 and len(parts[-1]) == 1:
            city = " ".join(parts[:-1])
            hits = [(c, k) for c, k in teams if c == city and k.startswith(parts[-1])]
    return f"{hits[0][0]} {hits[0][1]}" if len(hits) == 1 else None

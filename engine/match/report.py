"""docs/launch/match-report.md: match rate per sport and venue, and a count (with examples) for every unmatched reason.

Only the block between the two markers is generated; anything a person writes outside it (prior art, terms of use) is kept.
"""
from __future__ import annotations

import time

BEGIN, END = "<!-- generated:match -->", "<!-- /generated:match -->"
REASON_TEXT = {
    "prop_unsupported": "player or special prop, not moneyline/spread/total",
    "period_unsupported": "half, quarter or period market",
    "team_total_unsupported": "single-team total",
    "sport_not_covered": "no odds loaded for this sport (OddsPapi free budget covers 4 sports)",
    "no_odds_event": "no odds fixture with this kick-off (league not in the odds board, or too far ahead)",
    "team_name_mismatch": "an odds fixture starts at that time but the team names differ (alias table gap)",
    "ambiguous_event": "two odds fixtures fit",
    "ambiguous_team": "venue team name fits both sides (e.g. Los Angeles)",
    "no_odds_market": "fixture found, but the book has no price for that market type",
    "line_mismatch": "fixture found, book prices that market but not at this line",
    "game_started": "game already under way when matched",
    "side_unsupported": "outcome has no counterpart in the book's market",
    "whole_line_complement": "NO leg on a whole-number line (a push is possible, so not-over is not under)",
}


def _pct(a, b):
    return "n/a" if not b else f"{100 * a / b:.1f}%"


def render(stats: dict, meta: dict) -> str:
    L = [BEGIN, "", f"_Generated {time.strftime('%Y-%m-%d %H:%M UTC', time.gmtime(meta.get('now', time.time())))}. "
         f"Odds: {meta.get('odds_events', 0)} fixtures, {meta.get('odds_snaps', 0)} snapshots "
         f"({', '.join(f'{k} {v}' for k, v in sorted(meta.get('odds_by_sport', {}).items()))}). "
         f"Venues read: {', '.join(meta.get('venues', []))}._", "",
         "## Match rate", "",
         "`Supported` markets are moneyline, spread and total (everything else is a prop or a period market and is counted under its reason). "
         "`all` = matched / every market listed. `supported` = matched / supported. `covered` = matched / supported, leaving out sports "
         "we load no odds for. `fixture found` = matched / supported markets of games whose odds fixture was found (the line and market-type coverage).", "",
         "| Sport | Venue | Games | Games matched | Markets | Supported | Matched | Rate (all) | Rate (supported) | Rate (covered) | Rate (fixture found) |",
         "|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|"]
    tot = {}
    for (sport, venue), s in sorted(stats.items()):
        r = {k: v[0] for k, v in s["reasons"].items()}
        cov = s["supported"] - r.get("sport_not_covered", 0)
        found = s["matched"] + sum(r.get(k, 0) for k in ("no_odds_market", "line_mismatch", "side_unsupported", "ambiguous_team"))
        L.append(f"| {sport} | {venue} | {s['games']} | {s['games_matched']} | {s['markets']} | {s['supported']} | {s['matched']} | "
                 f"{_pct(s['matched'], s['markets'])} | {_pct(s['matched'], s['supported'])} | {_pct(s['matched'], cov)} | {_pct(s['matched'], found)} |")
        t = tot.setdefault(venue, [0, 0, 0, 0, 0, 0])
        t[0] += s["markets"]; t[1] += s["supported"]; t[2] += s["matched"]; t[3] += s["games"]; t[4] += cov; t[5] += found
    for venue, t in sorted(tot.items()):
        L.append(f"| **all** | **{venue}** | {t[3]} |  | {t[0]} | {t[1]} | {t[2]} | {_pct(t[2], t[0])} | {_pct(t[2], t[1])} | {_pct(t[2], t[4])} | {_pct(t[2], t[5])} |")
    L += ["", "## Unmatched reasons", ""]
    agg: dict = {}
    for (sport, venue), s in stats.items():
        for r, (n, ex) in s["reasons"].items():
            a = agg.setdefault(r, {"n": 0, "by": {}, "ex": []})
            a["n"] += n
            a["by"][f"{sport}/{venue}"] = n
            a["ex"] += [f"{sport}/{venue}: {e}" for e in ex[:2]]
    L += ["| Reason | Count | Meaning | Where (sport/venue) |", "|---|---:|---|---|"]
    for r, a in sorted(agg.items(), key=lambda kv: -kv[1]["n"]):
        where = ", ".join(f"{k} {v}" for k, v in sorted(a["by"].items(), key=lambda kv: -kv[1])[:6])
        L.append(f"| `{r}` | {a['n']} | {REASON_TEXT.get(r, '')} | {where} |")
    L += ["", "### Examples", ""]
    for r, a in sorted(agg.items(), key=lambda kv: -kv[1]["n"]):
        L.append(f"- `{r}` ({a['n']})")
        for e in a["ex"][:4]:
            L.append(f"  - {e}")
    L += ["", END]
    return "\n".join(L)


def write(path, block: str) -> None:
    try:
        old = open(path).read()
    except FileNotFoundError:
        old = ""
    if BEGIN in old and END in old:
        a, b = old.index(BEGIN), old.index(END) + len(END)
        new = old[:a] + block + old[b:]
    else:
        new = ("# Match report: odds fixtures to Kalshi and Polymarket sports markets\n\n" + block + "\n" + old)
    with open(path, "w") as f:
        f.write(new)


# --- M3: Polymarket vs Kalshi directly (engine/match/cross.py) ----------------------------------------------------------------
XBEGIN, XEND = "<!-- generated:cross -->", "<!-- /generated:cross -->"
XREASON_TEXT = {
    "prop_unsupported": "player or special prop: never paired",
    "period_unsupported": "half, quarter or period market: never paired",
    "team_total_unsupported": "single-team total: never paired",
    "sport_not_on_kalshi": "Kalshi lists no game for this sport",
    "no_kalshi_game": "no Kalshi game with both teams (Kalshi does not list it, or a name is missing from the alias table)",
    "kickoff_gap": "both teams found on Kalshi but the kick-offs are more than 15 minutes apart",
    "ambiguous_game": "two Kalshi events fit the game",
    "no_kalshi_market": "same game on Kalshi, but not this market type",
    "line_mismatch": "same game and market type on Kalshi, but not this line",
    "whole_line": "whole-number spread or total: a push is possible, never paired",
    "no_quote": "paired market but Kalshi has no usable ask (none, under 1 or over 99 cents, or under 10 contracts)",
    "match_error": "a malformed row; the game was skipped",
}
# Polymarket market_type (output/markets.json) -> the types cross.py pairs; sports Kalshi lists game markets for
PAIRED_TYPES = {"moneyline", "spreads", "totals"}
KALSHI_SPORTS = {"nba", "nfl", "nhl", "soccer", "ncaab", "cfb"}


def render_cross(stats: dict, meta: dict) -> str:
    """stats from cross.summarize(); meta: now, kalshi_games, pm_games."""
    when = time.strftime("%Y-%m-%d %H:%M UTC", time.gmtime(meta.get("now", time.time())))
    L = [XBEGIN, "", f"_Generated {when} from {meta.get('pm_games', 0)} Polymarket games and {meta.get('kalshi_games', 0)} Kalshi games._", "",
         "| Sport | Polymarket markets | Eligible | Matched | Matched / eligible |", "|---|---:|---:|---:|---:|"]
    t = [0, 0, 0]
    for sport, s in sorted(stats.items()):
        L.append(f"| {sport} | {s['markets']} | {s['eligible']} | {s['matched']} | {_pct(s['matched'], s['eligible'])} |")
        t = [t[0] + s["markets"], t[1] + s["eligible"], t[2] + s["matched"]]
    L.append(f"| **all** | {t[0]} | {t[1]} | {t[2]} | {_pct(t[2], t[1])} |")
    agg: dict = {}
    for sport, s in stats.items():
        for r, (n, ex) in s["reasons"].items():
            a = agg.setdefault(r, {"n": 0, "by": {}, "ex": []})
            a["n"] += n
            a["by"][sport] = n
            a["ex"] += [f"{sport}: {e}" for e in ex[:2]]
    L += ["", "### Why markets did not pair", "", "| Reason | Count | Meaning | Where |", "|---|---:|---|---|"]
    for r, a in sorted(agg.items(), key=lambda kv: -kv[1]["n"]):
        where = ", ".join(f"{k} {v}" for k, v in sorted(a["by"].items(), key=lambda kv: -kv[1])[:6])
        L.append(f"| `{r}` | {a['n']} | {XREASON_TEXT.get(r, '')} | {where} |")
    L += ["", "Examples:", ""]
    for r, a in sorted(agg.items(), key=lambda kv: -kv[1]["n"]):
        L.append(f"- `{r}`: " + "; ".join(a["ex"][:2]))
    gaps = meta.get("gaps") or {}
    if gaps:
        from engine.match import cross
        L += ["", "### Kalshi event time minus Polymarket kick-off (calibrates `KICKOFF_LEAD_S`)", "",
              "Pairs that agree on teams, market type and line, whatever their kick-off gap. Hours; the matcher assumes Kalshi's time is kick-off + "
              f"{kalshi_lead_h():g} h, so a median far from that means the lead is wrong.", "",
              "| Sport | Pairs | Min | P25 | Median | P75 | Max |", "|---|---:|---:|---:|---:|---:|---:|"]
        for sport, xs in sorted(gaps.items()):
            q = cross.percentiles(xs)
            if q:
                L.append(f"| {sport} | {len(xs)} | " + " | ".join(f"{x / 3600:.2f}" for x in q) + " |")
    L += ["", XEND]
    return "\n".join(L)


def kalshi_lead_h() -> float:
    from engine.match import kalshi
    return kalshi.KICKOFF_LEAD_S / 3600


def scan_eligibility(markets: list[dict]) -> dict:
    """Offline view of output/markets.json: per sport, Polymarket markets, how many are a type cross.py pairs
    (moneyline, spread, total) in a sport Kalshi lists, and how many are not (with the reason). Matched is NOT measured here:
    it needs Kalshi's own listing."""
    st: dict = {}
    for m in markets:
        if m.get("category") != "sports":
            continue
        sport = m.get("niche") or "sports"
        s = st.setdefault(sport, {"markets": 0, "paired_type": 0, "kalshi_sport": sport in KALSHI_SPORTS, "other": {}})
        s["markets"] += 1
        mt = m.get("market_type")
        if mt in PAIRED_TYPES:
            s["paired_type"] += 1
        else:
            s["other"][mt] = s["other"].get(mt, 0) + 1
    return st


def render_cross_offline(st: dict, meta: dict) -> str:
    when = time.strftime("%Y-%m-%d %H:%M UTC", time.gmtime(meta.get("now", time.time())))
    scanned = time.strftime("%Y-%m-%d %H:%M UTC", time.gmtime(meta.get("scanned_at", 0)))
    L = [XBEGIN, "", f"_Generated {when} offline from `output/markets.json` (Polymarket scan of {scanned}). "
         "**No Kalshi listing was available, so Matched is not measured.** Run `python -m engine xvenue --research --report docs/launch/match-report.md` "
         "(or set `KALSHI_DATA_PERMISSION=true`) from a machine that reaches Kalshi and Polymarket to fill it in._", "",
         "| Sport | Polymarket markets | Pairable type (moneyline, spread, total) | Kalshi lists this sport | Matched |", "|---|---:|---:|---|---|"]
    t = [0, 0]
    for sport, s in sorted(st.items(), key=lambda kv: -kv[1]["markets"]):
        L.append(f"| {sport} | {s['markets']} | {s['paired_type']} | {'yes' if s['kalshi_sport'] else 'no'} | not measured |")
        t = [t[0] + s["markets"], t[1] + s["paired_type"]]
    L.append(f"| **all sports** | {t[0]} | {t[1]} | | |")
    L += ["", XEND]
    return "\n".join(L)


def write_cross(path, rows, now, pm_games=0, kalshi_games=0, gaps=None) -> None:
    from engine.match import cross
    block = render_cross(cross.summarize(rows), {"now": now, "pm_games": pm_games, "kalshi_games": kalshi_games, "gaps": gaps})
    _write_block(path, block, XBEGIN, XEND)


def _write_block(path, block: str, begin: str, end: str) -> None:
    try:
        old = open(path).read()
    except FileNotFoundError:
        old = ""
    if begin in old and end in old:
        a, b = old.index(begin), old.index(end) + len(end)
        new = old[:a] + block + old[b:]
    else:
        new = old.rstrip() + "\n\n## Polymarket vs Kalshi, directly (M3)\n\n" + block + "\n"
    with open(path, "w") as f:
        f.write(new)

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

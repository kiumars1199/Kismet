# Later (scope frozen Dec 1–2, 2026)

Ideas and review nice-to-haves logged instead of built. None blocks launch.

## From reviews and walk-throughs (Dec 2)
- payout.py: makedirs order
- refresh.yml: turn book_log off in the GitHub refresh
- Coinbase/Kraken/NOAA terms check (hosts refused here)
- weather: NBM TXN vs midnight high
- US chip flash before meta loads
- email templates still emerald; OG images still Space Grotesk
- admin page -mx-4 -my-6 after #169; duplicate Inter Tight load in (share) layout
- #184 Check: second card stacks score+formula+"Estimated return"; move to Details; gap above result
- #188 PickSports: tiles show "N open" not "N bets now"
- #192 AdminShare: page back header duplicates app header
- #180 bet bar "Pays 1.16x on…" line repeats hero; clipped at 820/1440
- #180 save/alert/share in action row, not top bar (mockup has top bar)
- #186 Account: old Plan/Sign-in/MCP sections still below new rows (not in mockup)
- #190 weekly alert can be crowded out Monday when cap used; Price-moves change inside 60-min cooldown dropped
- "estimated return" wording (model estimate) on about/pricing/alerts — reword to chance language
- #194 Combos: subtitle/detail header wording drift from mockup ("2 bets in one…", "Chance both win")
- #194 Free combo chances rounded to 5% so "How we got" numbers don't multiply out
- check:js headroom ~0.8 kB on / — budget for any new landing code
- My bets fill rows show raw market question while detail title shows row label ('X to win'): unify labels
- Empty range: "jump" goes to 1.1–1.5x, not the next range with bets
- Stale-price banner amber #F59E0B and red "Updated" dot = extra accents
- Check: missing "Free plan: 1 check left today" line
- Signed-out /?m=<id> (old /bets?m= links) hits signup wall
- Process lesson: #191 merge silently dropped #188/#190; CI stayed green because the merge removed their tests too
- My list rows show estimated return whether or not the bet is a pick
- zeroPicks.ts / counts.json meta.tiers.best use engine count (pre US-price rule); /markets card estimated-return hide keyed on exact text
- Free opening a Best bet directly (/m/id) whose 5-pt floor <= price still reads 'X% / price X%'

# Later (scope frozen Dec 1–2, 2026)

Ideas and review nice-to-haves logged instead of built. None blocks launch.

## From reviews and walk-throughs (Dec 2)
- iPhone walkthrough (Dec 12), owner calls: My bets Edit asks for "Shares", not dollars; logging defaults to $100 while cards say $10; the Filters sheet is power-user (Kelly, liquidity, 1H/2Q) and its Multiplier ranges differ from the Today tabs; pricing compare table hides Pro/Premium behind a sideways swipe; sticky Get Pro + tab bar take a third of a Mini; Parlay page needs a sticky summary; Kalshi titles like "?: Not Mars" and "90000 to 92000"; Kalshi bet page says the Kalshi price twice; jargon left (Kelly, "edge in points", Validated, fill check, order book, flagged bets); orange warnings on the detail page vs Ice-only; search with no match has no "nothing found" line (the "Celtics" miss did not reproduce: the Kalshi list finds it by Celtics, Lakers or Boston).
- Owner: the venue table's Kalshi payout uses the $100-order fee (rounded up to the cent, whole-cent price; engine/venues.py), the Kalshi card uses the per-contract fee (Dec 6). Whole cents differ only at 89c (1.11x vs 1.12x); tenth-cent long shots differ more. Pick one rule (Dec 12 audit).
- Owner: a signed-out /m/kalshi:<ticker> link goes to the login, a Polymarket one shows the teaser. A Kalshi teaser would make shared Kalshi links work (Dec 12).
- Hydration (re-measured Dec 12 after #277): about 1 in 5 phone loads of / and /status throw React #418 at <main>. Stack: the scheduler's concurrent render, in beginWork for a Suspense boundary (not our code). Server HTML in <main> is the page's <article> and then Next's empty boundary (`<!--$--><!--/$-->`, the metadata/outlet slot); on those loads the client reaches that boundary first because the page's RSC chunk hasn't streamed in yet. React recovers by client-rendering the page (measured CLS 0, no visible flash). Not fixable on our side without a <Suspense> around {children}, which would let the shell flush before the page and turn notFound()/redirect() into soft 200s (meta refresh). Next 15.5.31 (Dec 29) is the newest 15.5. Revisit on Next 16. Repro: scratchpad hprod5.js / hprod7.js (stack).
- Polymarket bet page opened directly (Dec 29): the browser refuses 9 early script loads, because Next 15's `next/dynamic` leaves our security policy's nonce off them (`preload-chunks.js`); the page then loads them itself. Tried with a patched Next: usable in 0.93 s instead of 1.05 s (4x slowed processor, 1.2 MB/s). Not worth carrying a patched Next through every security update. Next 16 passes the nonce, so it goes away with that upgrade.
- DONE Dec 12: payout.py: makedirs order
- DONE Dec 12: refresh.yml: turn book_log off in the GitHub refresh (KISMET_BOOK_LOG=off)
- Coinbase/Kraken/NOAA terms check (hosts refused here)
- weather: NBM TXN vs midnight high
- US chip flash before meta loads
- DONE in M7: email templates (own mail, Supabase Auth files) now Ice #8CCBFF on #0A0D12 with an Inter Tight heading; share images (default and /api/og/bet) use Inter Tight (app/InterTight-Bold.ttf, cut from the site font); Space Grotesk file removed
- admin page -mx-4 -my-6 after #169; duplicate Inter Tight load in (share) layout
- #184 Check: second card stacks score+formula+"Estimated return"; move to Details; gap above result
- #188 PickSports: tiles show "N open" not "N bets now"
- #192 AdminShare: page back header duplicates app header
- #180 bet bar "Pays 1.16x on…" line repeats hero; clipped at 820/1440
- #180 save/alert/share in action row, not top bar (mockup has top bar)
- DONE in M7: #186 Account: the Plan card is merged into the identity row (plan, status, renewal) with "Manage billing or cancel" for paid plans; Sign-in is one plain sign-out group (method line, Sign out, Sign out everywhere); the MCP setup is one closed "Use Kismet in Claude" row
- DONE Dec 12 (weekly part): #190 weekly alert can be crowded out Monday when cap used (weekly_results is exempt from the daily cap now); Price-moves change inside 60-min cooldown dropped
- DONE in M7 (copy): "estimated return" reworded to chance/payout language on /about, /markets, /disclaimer, /tools, the extension connect page, settings, the /m/<id> share description, My list, combo rows and tray, trade ticket, Check, alert messages, the fill line.
- LEFT (needs a coordinated rewrite of test/one-return, s3/s6/overhaul-cards/launch-f01 specs): the per-bet "est. return" figure on a validated pick's BetCard, Why this bet?, compact MarketCard and drawer headline, the All markets "Estimated return" column and its filter/sort, the "Estimated return crosses a level" alert rule (its threshold is a return %), CSV export, dashboards panel, My bets/Results return rows, the extension side panel. None shows while nothing validates (zero-picks e2e).
- #194 Combos: subtitle/detail header wording drift from mockup ("2 bets in one…", "Chance both win")
- #194 Free combo chances rounded to 5% so "How we got" numbers don't multiply out
- check:js headroom ~0.8 kB on / — budget for any new landing code
- DONE Dec 12: My bets rows, edit dialog, Remove confirm and button labels all use the one plain title (rowTitle)
- DONE in M7: Empty range: an empty payout range moves to the nearest next range that has bets (nearest after it, wrapping, once per range); the empty state's button uses the same rule (lib/ice-home nextRangeWithBets)
- DONE in M7: stale-price banner and the Updated dot/text (header pill and /status) use the Ice palette (solid ice dot fresh, hollow ice ring after 3 h, grey ring after 6 h). --warning stays for other warnings (payment failed, etc.)
- DONE in M7: Signed-out /?m=<id> (old /bets?m= links) now redirects to /m/<id> (the teaser with Sign up free and Log in; side and ?ref= kept)
- Process lesson: #191 merge silently dropped #188/#190; CI stayed green because the merge removed their tests too
- DONE in M7: My list rows show estimated return whether or not the bet is a pick: rows now show the chance to win
- DONE in M7: zeroPicks.ts / counts.json meta.tiers.best use the engine count (pre US-price rule): buildStore and engine/precompute.py now write the one Best bets count (lib/data/counts.ts) into meta.tiers.best
- LEFT: /markets card estimated-return hide keyed on exact text
- DONE in M7: Free opening a Best bet directly (/m/id) whose 5-pt floor <= price still reads 'X% / price X%': it now gets the plain chance view (respond.ts plainForFree)

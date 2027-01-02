# Kismet UI v2 ("Ice") — approved by Q, Dec 1 2026

Source of truth for the redesign. The `.dc.html` files here are the approved phone mockups (390×844). They are
reference HTML with inline styles: read them for exact layout, copy, spacing and colors. They are not app code
(`support.js` is the design tool's runtime and is not in the repo). All bets and numbers in them are sample data;
`[brackets]` are text the model fills in.

## Tokens
| Token | Value | Use |
|---|---|---|
| bg | `#0A0D12` | page background, plus a faint top glow: `radial-gradient(110% 40% at 50% -5%, rgba(140,203,255,.16), transparent 70%)` |
| surface-1 | `#121821` | cards, rows, inputs |
| surface-2 | `#18202B` | stat boxes inside cards |
| border | `#212A36` | 1px card and divider borders |
| text | `#F2F6FA` | primary text |
| muted | `#A0AAB8` | secondary text (passes 4.5:1 on bg and surface-1) |
| faint | `#8A95A5` | labels, captions (passes 4.5:1) |
| track | `#25303D` | empty part of bars and switches |
| accent (Ice) | `#8CCBFF` | our win %, active tab, primary buttons, top-pick outline. Only accent color. |
| on-accent | `#06121D` | text on accent |
| won / lost | `#8BE0B0` / `#FF9C9C` | only for settled results in My bets, always with the word "Won"/"Lost" |

Type: headings and big numbers `Inter Tight` 700–800; body `Inter` 400–700; `font-variant-numeric: tabular-nums`
everywhere numbers appear. Body ≥15px, captions ≥12px. Radius: cards 18px, hero sections 22px, buttons 14px,
chips/pills 999px. Tap targets ≥44px. Icons: 1.8px stroke, 22px.

## Core rules
- The win % (ours) is the biggest number on every bet row, in accent, on the left, with "price N%" under it.
  The bet is in the middle, the payout ("1.42x", "payout") on the right. Top pick in a list gets an accent outline and a "TOP PICK" pill.
- Home is organized by **payout range tabs** (1.1–1.5x · 1.5–3x · 3x+, each with its count), and inside a range
  sorted by **highest chance to win first**; since Dec 29, 2026 the bets on who wins a game come before its spreads, totals and player bets. A sort control allows "Highest payout". Sport chips under the tabs.
- Bottom tabs (3, Dec 8): Today, Parlay, My bets. Top bar: logo, Search, Alerts, one Menu button (Results, Alerts, My list, All bets, Tools, Dashboards, Settings, How it works, Plan, Account, Log out). Check a bet / a combo are linked from the Parlay page and the footer. Signed out: How it works, Pricing, Sign up. Remove the old 9-item nav
  and the Kalshi page.
- Users never see cents. Payouts as multipliers. Chances as %.
- One sentence explains every number ("The price treats this as a 70% shot. We give it 80%. That gap is your edge.").
- Disclaimer on every page footer / sheet: "Market analytics, not financial advice. Based on past results. 18+."
  plus "Bet only what you can afford to lose." under every bet button.

## Screens (file → route)
| Mockup | Route | Notes |
|---|---|---|
| Welcome | `/about` (signed out) + sign-in | value line, one real top bet card, Google / email, 18+ line |
| PickSports | onboarding step | sports grid with live bet counts + payout preference (Safer / ~2x / Big 3x+); preference sets the default home tab |
| Main | `/` | payout range tabs, sport chips, ranked rows |
| A-HomeByPayout | `/` with sort=payout | same rows, payout on the left |
| Empty | `/` when a range has 0 bets | never a dead end: "Alert me" + jump to next range |
| Search | search overlay | best bets first, then "other markets, no edge right now" |
| A-Detail | bet drawer/page | chance + payout hero, us-vs-price bar, price-today sparkline, Why, track-record link, How to place (3 steps incl. max price where the edge holds), save, alert, share, "I placed this" |
| A-Combos | `/combos` | range tabs (~2x, 3–5x, 10x+), rows: combined % (ours) + price, legs, payout |
| ComboDetail | combo drawer | hero, the legs (tap → bet detail), "how we got N%" in one sentence, where to place |
| Check | `/check` | paste link or search; verdict pill (Good value / Fair / Overpriced), we say / price / pays, "Want a bigger payout?" suggestion; Free: 1 check a day |
| MyBets | `/bets` | record (W–L), return, "we expected X%, you won Y%", Open / Settled tabs |
| Results | `/results` | picks won vs predicted overall and per rating band; nothing removed; ratings >15 pts not shown as picks |
| Alerts | `/alerts` | 5 toggles, max 5 alerts a day |
| Account | `/account` | plan, upgrade card, invite progress (n of 5), settings, Limits and breaks, help, admin row (admins only), disclaimer + 1-800-GAMBLER |
| Invite | `/invite` | 5-step progress, personal QR, copy link, share |
| Plans | `/pricing` | Monthly / Yearly toggle (yearly pre-selected), Pro card highlighted, Premium card, sticky CTA with per-month price |
| AdminShare | `/admin/share` | big QR for the selected campaign link, Full screen, Copy link, scans/sign-ups today/all time, campaign links list with sign-up counts, New link |
| AdminQR | `/admin/share/qr` | white full-screen QR to show people in person |

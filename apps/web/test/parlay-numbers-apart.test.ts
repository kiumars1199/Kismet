// Jan 2: "Over 50.5" with "Over 45.5" not to happen had a chance and a payout in the parlay checker, and no score can win both.
import { expect, it } from "vitest";
import { twoWinners } from "@/lib/check/onlyOneWins";

const leg = (ticker: string, outcome: string, event = "the number") => ({ marketId: `kalshi:${ticker}`, side: (/^not /i.test(outcome) ? 1 : 0) as 0 | 1, event, outcome });

it.each([
  ["a total over one line and under a lower one", leg("KXNBATOTAL-26DEC29CHIATL-204", "Over 203.5 points"), leg("KXNBATOTAL-26DEC29CHIATL-198", "Not Over 197.5 points")],
  ["a team by more than 27.5 but not by more than 5.5", leg("KXNBASPREAD-26DEC29HOULAL-HOU28", "Houston wins by over 27.5 points"), leg("KXNBASPREAD-26DEC29HOULAL-HOU6", "Not Houston wins by over 5.5 points")],
  ["20+ points but not 10+", leg("KXNBAPTS-26DEC29CHIATL-CHITJONES30-20", "Tre Jones: 20+"), leg("KXNBAPTS-26DEC29CHIATL-CHITJONES30-10", "Not Tre Jones: 10+")],
  ["two high temperatures", leg("KXHIGHNY-26DEC29-B46.5", "46° to 47°"), leg("KXHIGHNY-26DEC29-B50.5", "50° to 51°")],
  ["a low and a high one", leg("KXHIGHNY-26DEC29-T46", "45° or below"), leg("KXHIGHNY-26DEC29-T53", "54° or above")],
  ["bitcoin above one price and not above a lower one", leg("KXBTCD-27JAN0117-T61999.99", "$62,000 or above"), leg("KXBTCD-27JAN0117-T49999.99", "Not $50,000 or above")],
  ["jobs, with a minus", leg("KXPAYROLLS-26DEC-T200000", "Above 200,000"), leg("KXPAYROLLS-26DEC-T-50000", "Not Above -50,000")],
  ["two index ranges", leg("KXINX-26DEC31H1600-B7037", "7,025 to 7,049.9999"), leg("KXINX-26DEC31H1600-B7062", "7,050 to 7,074.9999")],
  ["two nominees of one party", leg("KXPRESNOMD-28-GNEWS", "Gavin Newsom", "2028 Democratic presidential nominee"), leg("KXPRESNOMD-28-JPRI", "J.B. Pritzker", "2028 Democratic presidential nominee")],
  ["a cut and a hike", leg("KXFEDDECISION-27JAN-C25", "Cut 25bps", "Fed decision in Jan 2027?"), leg("KXFEDDECISION-27JAN-H26", "Hike >25bps", "Fed decision in Jan 2027?")],
  ["two top shows", leg("KXNETFLIXRANKSHOW-27JAN04-RAI", "Raising The Cannons: Season 1", "Top US Netflix Show this week?"), leg("KXNETFLIXRANKSHOW-27JAN04-TWI", "The Twin: Limited Series", "Top US Netflix Show this week?")],
])("%s: can't win", (_, a, b) => { expect(twoWinners([a, b])).toBe(a.event); expect(twoWinners([b, a])).toBe(a.event); });

it.each([
  ["two lines of one total", leg("KXNBATOTAL-26DEC29CHIATL-204", "Over 203.5 points"), leg("KXNBATOTAL-26DEC29CHIATL-198", "Over 197.5 points")],
  ["over the lower line and not the higher", leg("KXNBATOTAL-26DEC29CHIATL-204", "Not Over 203.5 points"), leg("KXNBATOTAL-26DEC29CHIATL-198", "Over 197.5 points")],
  ["one number left between", leg("KXNBATOTAL-26DEC29CHIATL-204", "Not Over 203.5 points"), leg("KXNBATOTAL-26DEC29CHIATL-203", "Over 202.5 points")],
  ["above 2 and not above 3, which 3 is", leg("KXCPIYOY-26DEC-T3.0", "Not Above 3.0%"), leg("KXCPIYOY-26DEC-T2.9", "Above 2.9%")],
  ["neither of two temperatures", leg("KXHIGHNY-26DEC29-B46.5", "Not 46° to 47°"), leg("KXHIGHNY-26DEC29-T46", "Not 45° or below")],
  ["two players' points", leg("KXNBAPTS-26DEC29CHIATL-CHITJONES30-20", "Tre Jones: 20+"), leg("KXNBAPTS-26DEC29CHIATL-ATLTYOUNG11-10", "Not Trae Young: 10+")],
  ["two days' temperatures", leg("KXHIGHNY-26DEC29-B46.5", "46° to 47°"), leg("KXHIGHNY-26DEC30-B50.5", "50° to 51°")],
  ["the prices of two months", leg("KXCPIYOY-26DEC-T3.5", "Above 3.5%"), leg("KXCPIYOY-27JAN-T3.0", "Not Above 3.0%")],
  ["a price that can touch both", leg("KXBTCHIT-27-T150000", "Above $150,000", "What price will Bitcoin hit in 2027?"), leg("KXBTCHIT-27-T60000", "Below $60,000", "What price will Bitcoin hit in 2027?")],
  ["millions and thousands", leg("KXTSA-27JAN02-T900", "Above 900k"), leg("KXTSA-27JAN02-T1", "Not Above 1.1M")],
  ["dates", leg("KXSHUT-27-JAN1", "Before Jan 1, 2027"), leg("KXSHUT-27-FEB1", "Not Before Feb 1, 2027")],
])("%s: could still win", (_, a, b) => { expect(twoWinners([a, b])).toBeNull(); expect(twoWinners([b, a])).toBeNull(); });

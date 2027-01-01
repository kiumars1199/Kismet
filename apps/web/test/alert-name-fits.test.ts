// Dec 25: an alert's name longer than the server takes (80) was refused as if the connection had dropped.
import { expect, it } from "vitest";
import { savedTitle, targetName } from "@/components/watch/MyList";
import { phoneWords, shortBet } from "@/lib/shortBet";
import { ROW } from "@/lib/repo/schemas";

it("a target price's alert name always fits, keeps the price, and a short one is whole", () => {
  expect(targetName("Texans to beat Colts", 0.6)).toBe("Texans to beat Colts: price at 60% or lower");
  const long = "RCD Mallorca vs Barcelona: at least one team not to score in the 1st half";
  for (const t of [0.01, 0.6, 0.605, 0.99]) for (let n = 40; n <= long.length; n++) {
    const name = targetName(long.slice(0, n), t);
    expect(ROW.alert_rules.shape.name!.safeParse(name).success, name).toBe(true);
    expect(name).toMatch(/: price at [\d.]+% or lower$/);
  }
  expect(targetName(long, 0.6)).toBe("RCD Mall…: at least one team not to score in the 1st half: price at 60% or lower");
});

// Dec 30: the end was cut, and a bet's name ends with its side: the alert on "Jermaine Wattimena not to win" was called "Luke Humphries vs Jermaine Wattimena: Jermaine Wattim…"
it("an alert's name keeps the bet's side", () => {
  const darts = "Luke Humphries vs Jermaine Wattimena: Jermaine Wattimena not to win";
  expect(targetName(darts, 0.8)).toBe("Luke Humphries vs Jermain…: Jermaine Wattimena not to win: price at 80% or lower");
  const college = "Texas A&M-Corpus Christi vs Stephen F. Austin: Texas A&M-Corpus Christi not to win";
  expect(college.length).toBeGreaterThan(80);
  expect(shortBet(college, 80)).toMatch(/^Texas A&M-Corpus Christi vs .*…: Texas A&M-Corpus Christi not to win$/);
  expect(shortBet(darts, 80)).toBe(darts);
  for (const room of [20, 40, 60]) expect(shortBet("A name with no side after a colon, and a very long one, so it has to be cut somewhere", room).length).toBeLessThanOrEqual(room);
});

it("a phone's notification says which side, in the one line it shows of the title", () => {
  const name = "Luke Humphries vs Jermaine Wattimena: Jermaine Wattimena not to win";
  expect(phoneWords(`DARTS · ${name}`, "Pays 1.19x")).toEqual({ title: "Luke Hum…: Jermaine Wattimena not to win", body: `${name}\nPays 1.19x` });
  for (const t of ["NBA · Lakers to beat Celtics", "Your week", "Michigan-Dearborn to beat Central Michigan State", "Parlay · 3 bets: Lakers to beat Celtics + Knicks to beat Nets"])
    expect(phoneWords(t, "x")).toEqual({ title: t, body: "x" });
});

it("a bet that is gone is still named from what was saved", () => {
  expect(savedTitle(true, null, null, null, 0)).toBe("Bet no longer listed");
});

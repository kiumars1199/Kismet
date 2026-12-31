// Dec 31: "Jobs numbers in Dec 2026: Above 100,000" never said a hundred thousand of what, and gold's price had no comma ("Above $3448") where bitcoin's has.
import { expect, test } from "vitest";
import { kalshiSideText, kalshiTitle } from "@/lib/kalshiHome";

test("the monthly jobs bet says jobs added", () => {
  expect(kalshiTitle("Jobs numbers in Dec 2026?", "Above 100,000")).toBe("Jobs added in Dec 2026: Above 100,000");
  expect(kalshiTitle("Jobs numbers in Dec 2026?", "Not Above -25,000")).toBe("Jobs added in Dec 2026: -25,000 or below");
  expect(kalshiSideText("Jobs numbers in Dec 2026?", "Not Above 100,000")).toBe("100,000 or below");
});

test("a price of a thousand dollars and up has its comma, the others stay", () => {
  const gold = "Gold price on Dec 31, 2026 at 5:00 PM EST?";
  expect(kalshiTitle(gold, "Above $3448")).toBe("Gold price on Dec 31, 2026 at 5:00 PM EST: Above $3,448");
  expect(kalshiTitle(gold, "Not Above $3448")).toBe("Gold price on Dec 31, 2026 at 5:00 PM EST: $3,448 or below");
  expect(kalshiSideText(gold, "Above $3448")).toBe("Above $3,448");
  const btc = "BTC price on Jan 1, 2027 at 5pm EST?";
  expect(kalshiTitle(btc, "$1250000 or above")).toMatch(/: \$1,250,000 or above$/);
  expect(kalshiTitle(btc, "$50,000 or above")).toMatch(/: \$50,000 or above$/);
  expect(kalshiTitle("US gas prices this week", "Above $3.34")).toMatch(/: Above \$3\.34$/);
});

test("an Oscar is named once, also for a film with a colon in its name", () => {
  const q = "Oscar Winner: Best Picture";
  expect(kalshiTitle(q, "The Odyssey")).toBe("Best Picture Oscar: The Odyssey");
  expect(kalshiTitle(q, "Not Dune: Part Three")).toBe("Best Picture Oscar: not Dune: Part Three");
  expect(kalshiSideText(q, "Dune: Part Three")).toBe("Dune: Part Three");
  expect(kalshiSideText(q, "Not Dune: Part Three")).toBe("Not Dune: Part Three");
});

test("the S&P's ranges end in two decimals", () => {
  const q = "S&P price range on Dec 31, 2026 at 4pm EST?";
  expect(kalshiTitle(q, "7,500 to 7,524.9999")).toBe("S&P price range on Dec 31, 2026 at 4pm EST: 7,500 to 7,524.99");
  expect(kalshiSideText(q, "Not 7,024.9999 or below")).toBe("Above 7,024.99");
});

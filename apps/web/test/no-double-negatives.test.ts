// Dec 30: the No side of a number was a double negative, "The price of Bitcoin not to be less than $62,000". Said the other way round where one number decides it.
import { expect, it } from "vitest";
import { plainTitle } from "@/lib/card";

const title = (question: string, outcome: "Yes" | "No") => plainTitle({ question, event: "", category: "finance", niche: "", market_type: "yes/no" } as never, { outcome, side_index: outcome === "Yes" ? 0 : 1 } as never);

it.each([
  ["Will the price of Bitcoin be less than $62,000 on November 19?", "Bitcoin below $62,000 on Nov 19", "Bitcoin at or above $62,000 on Nov 19"],
  ["Will the price of Bitcoin be greater than $74,000 on November 21?", "Bitcoin above $74,000 on Nov 21", "Bitcoin at or below $74,000 on Nov 21"],
  ["Will Google (GOOGL) close above $285 on November 17?", "Google (GOOGL) to close above $285 on Nov 17", "Google (GOOGL) to close at or below $285 on Nov 17"],
  ["Will NVIDIA (NVDA) Q3 Data Center revenue be above $110B?", "NVIDIA (NVDA) Q3 Data Center revenue to be above $110B", "NVIDIA (NVDA) Q3 Data Center revenue to be at or below $110B"],
  ["Will the US national average gas price be less than $3.7900 on November 17?", "The US national average gas price to be less than $3.79 on Nov 17", "The US national average gas price to be at or above $3.79 on Nov 17"],
  ["Will Elon Musk post fewer than 40 tweets from November 16 to November 18, 2026?", "Elon Musk to post fewer than 40 tweets from Nov 16 to Nov 18", "Elon Musk to post 40 or more tweets from Nov 16 to Nov 18"],
  ["Will there be more than 13 earthquakes of 5.5 or above magnitude worldwide?", "More than 13 earthquakes of 5.5 or above magnitude worldwide", "13 or fewer earthquakes of 5.5 or above magnitude worldwide"],
])("%s", (q, yes, no) => {
  expect(title(q, "Yes")).toBe(yes);
  expect(title(q, "No")).toBe(no);
});
it.each([
  ["Will Bitcoin close above $100,000 before July?", "Bitcoin not to close above $100,000 before July"],   // not once is not "at or below"
  ["Will the Fed raise rates by more than 25 bps in March?", "The Fed not to raise rates by more than 25 bps in March"],
  ["Will Ethereum dip to $1,700 November 16-22?", "Ethereum not to dip to $1,700 Nov 16–22"],
  ["Will Elon Musk post 190-214 tweets from November 16 to November 18, 2026?", "Elon Musk not to post 190–214 tweets from Nov 16 to Nov 18"],
])("%s keeps its not", (q, no) => { expect(title(q, "No")).toBe(no); });

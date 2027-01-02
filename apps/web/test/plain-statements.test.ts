import { describe, expect, it } from "vitest";
import { plainTitle } from "@/lib/card";

const sides = (question: string) => (["Yes", "No"] as const).map((outcome, side_index) =>
  plainTitle({ question, event: question, category: "politics", niche: "", market_type: "" } as never, { outcome, side_index } as never));

// Real Polymarket questions of Dec 31. The No side was the question with "No" or "Not:" in front: "No Putin out as President of Russia", "Not: Trump pardon Diddy".
describe("a headline said both ways", () => {
  it.each([
    ["Will Trump pardon Diddy before 2027?", "Trump to pardon Diddy before 2027", "Trump not to pardon Diddy before 2027"],
    ["Will the US recognize Palestine before 2027?", "The US to recognize Palestine before 2027", "The US not to recognize Palestine before 2027"],
    ["Will Ukraine re-enter Terny by December 31?", "Ukraine to re-enter Terny by Dec 31", "Ukraine not to re-enter Terny by Dec 31"],
    ["Will the People’s Bank of China not change rates by December 31?", "The People’s Bank of China not to change rates by Dec 31", "The People’s Bank of China to change rates by Dec 31"],
    ["Will Valve officially release Deadlock before 2027?", "Valve to officially release Deadlock before 2027", "Valve not to officially release Deadlock before 2027"],
    ["Will xAI have the best AI model on December 31?", "xAI to have the best AI model on Dec 31", "xAI not to have the best AI model on Dec 31"],
    ["Will any country leave NATO by December 31?", "Any country to leave NATO by Dec 31", "No country to leave NATO by Dec 31"],
    ["Will anyone be charged over Epstein disclosures?", "Anyone to be charged over Epstein disclosures", "No one to be charged over Epstein disclosures"],
    ["Will over 50 Senators vote for the Clarity Act?", "Over 50 Senators to vote for the Clarity Act", "At most 50 Senators to vote for the Clarity Act"],
    ["Will no second mandate to form a government be given?", "No second mandate to form a government to be given", "A second mandate to form a government to be given"],
    ["Putin out as President of Russia by December 31?", "Putin out as President of Russia by Dec 31", "Putin not out as President of Russia by Dec 31"],
    ["Ilhan Omar federally charged by December 31?", "Ilhan Omar federally charged by Dec 31", "Ilhan Omar not federally charged by Dec 31"],
    ["DOJ criminally charges NVIDIA by December 31?", "DOJ criminally charges NVIDIA by Dec 31", "DOJ not to criminally charge NVIDIA by Dec 31"],
    ["Trump meets with Putin by December 31?", "Trump meets with Putin by Dec 31", "Trump not to meet with Putin by Dec 31"],
    ["David Lisnard drops out of French presidential election by December 31?", "David Lisnard drops out of French presidential election by Dec 31", "David Lisnard not to drop out of French presidential election by Dec 31"],
    ["Next Grok Model (4.8+) released by December 31?", "Next Grok Model (4.8+) released by Dec 31", "Next Grok Model (4.8+) not released by Dec 31"],
    ["Farsi Island no longer under Iranian control by December 31?", "Farsi Island no longer under Iranian control by Dec 31", "Farsi Island still under Iranian control by Dec 31"],
    ["Metamask FDV above $1B one day after launch?", "Metamask FDV above $1B one day after launch", "Metamask FDV at or below $1B one day after launch"],
    ["Another US debt downgrade before 2027?", "Another US debt downgrade before 2027", "No other US debt downgrade before 2027"],
    ["Tim Walz in jail by December 31?", "Tim Walz in jail by Dec 31", "Tim Walz not in jail by Dec 31"],
    ["US strike on Mexico by December 31?", "US strike on Mexico by Dec 31", "No US strike on Mexico by Dec 31"],
    ["Exact Margin: BYU by 1-6?", "BYU to win by 1–6 points", "BYU not to win by 1–6 points"],
    ["Exact Margin: Texas by 25+?", "Texas to win by 25 or more points", "Texas not to win by 25 or more points"],
    ["Exact Margin: Tie?", "The game to end in a tie", "The game not to end in a tie"],
    ["Will the highest temperature in Miami be between 64°F and 65°F on December 31?", "Miami high 64–65°F on Dec 31", "Miami high outside 64–65°F on Dec 31"],
    ["Will there be 20 or more earthquakes of magnitude 7.0 or higher in 2026?", "20 or more earthquakes of magnitude 7.0 or higher in 2026", "19 or fewer earthquakes of magnitude 7.0 or higher in 2026"],
    ["Will there be exactly 3 ChatGPT outages in December 2026?", "Exactly 3 ChatGPT outages in Dec 2026", "Not exactly 3 ChatGPT outages in Dec 2026"],
    ["Will it snow in New York, NY the week of December 28?", "Snow in New York, NY the week of Dec 28", "No snow in New York, NY the week of Dec 28"],
    ["Will the close USD/JPY price at the end of 2026 be at least 180?", "The close USD/JPY price at the end of 2026 to be at least 180", "The close USD/JPY price at the end of 2026 not to be at least 180"],
    ["Will the next Gemini Pro model added to the Arena Leaderboard debut at a score of at least 1480?", "The next Gemini Pro model added to the Arena Leaderboard to debut at a score of at least 1480", "The next Gemini Pro model added to the Arena Leaderboard not to debut at a score of at least 1480"],
    ["Will Kacmarek: Anytime Touchdown", "Will Kacmarek to score a touchdown", "Will Kacmarek not to score a touchdown"],
  ])("%s", (q, yes, no) => expect(sides(q)).toEqual([yes, no]));
});

// Names read off 319 live Kalshi series on Dec 24: the ones that came out stiff ("not 21 mph or higher", "Where will it rain …? Not Houston").
import { describe, expect, it } from "vitest";
import { kalshiSideText, kalshiTitle } from "@/lib/kalshiHome";

const both = (q: string, o: string) => [kalshiTitle(q, o), kalshiTitle(q, `Not ${o}`)];
describe("Kalshi names a person would say", () => {
  it.each([
    ["Where will it rain this weekend (Dec 26 - Dec 27)?", "Houston", "Rain in Houston this weekend (Dec 26 - Dec 27)", "No rain in Houston this weekend (Dec 26 - Dec 27)"],
    ["Highest sustained wind speed in Chicago", "21 mph or higher", "Highest sustained wind speed in Chicago: 21 mph or higher", "Highest sustained wind speed in Chicago: below 21 mph"],
    ["US gas prices this week", "Above 3.1600", "US gas prices this week: Above $3.16", "US gas prices this week: $3.16 or below"],
    ["US gas prices this week", "Above 3.355", "US gas prices this week: Above $3.355", "US gas prices this week: $3.355 or below"],
    ["Denver vs Golden State: Race to 30 Points", "Denver", "Denver vs Golden State: Denver first to 30 points", "Denver vs Golden State: Denver not first to 30 points"],
    ["#1 on the Billboard Hot 100 chart for the Week of Jan 2, 2027?", "Olimpo", "“Olimpo” to be #1 on the Billboard Hot 100 chart, week of Jan 2, 2027", "“Olimpo” not to be #1 on the Billboard Hot 100 chart, week of Jan 2, 2027"],
    ["Top 10 on the Billboard Hot 100 chart for the Week of Jan 2, 2027?", "Olimpo", "“Olimpo” to be in the top 10 on the Billboard Hot 100 chart, week of Jan 2, 2027", "“Olimpo” not to be in the top 10 on the Billboard Hot 100 chart, week of Jan 2, 2027"],
    ["OpenRouter AI token usage in December", "Above 750T tokens", "OpenRouter AI token usage in December: Above 750T tokens", "OpenRouter AI token usage in December: 750T tokens or below"],
    ["Will humans colonize Mars before 2050?", "Before 2050", "Will humans colonize Mars before 2050? Yes", "Will humans colonize Mars before 2050? No"],
    // the same without "Will", and an answer that says the question again (Dec 26)
    ["Starship launches humans to Mars before 2030?", "Before 2030", "Starship launches humans to Mars before 2030? Yes", "Starship launches humans to Mars before 2030? No"],
    ["Harry Kane to sign with a Pro Football team before 2030?", "Harry Kane to sign with a Pro Football team before 2030", "Harry Kane to sign with a Pro Football team before 2030? Yes", "Harry Kane to sign with a Pro Football team before 2030? No"],
    ["Super Ballon d'Or awarded before 2030", "Super Ballon d'Or awarded", "Super Ballon d'Or awarded before 2030? Yes", "Super Ballon d'Or awarded before 2030? No"],
    ["Jose Altuve Career Regular Season Hits", "2,850+ Hits", "Jose Altuve Career Regular Season Hits: 2,850+ Hits", "Jose Altuve Career Regular Season Hits: fewer than 2,850 Hits"],
    ["Texas Sports", "1+ championships", "Texas Sports: 1+ championships", "Texas Sports: no championships"],
    ["Rain in New York", "Any rain", "Rain in New York", "No rain in New York"],
  ])("%s · %s", (q, o, yes, no) => expect(both(q, o)).toEqual([yes, no]));

  it("a date after the number, or a question that doesn't hold its answer, keeps the plain form", () => {
    expect(kalshiTitle("Bitcoin", "Not Above $90,000 on Friday")).toBe("Bitcoin: not above $90,000 on Friday");
    expect(kalshiTitle("Will the twin prime conjecture be resolved?", "Not Before 2030")).toBe("Will the twin prime conjecture be resolved? Not before 2030");
  });
  it("the side buttons use the same words", () => {
    const side = (q: string, o: string) => [kalshiSideText(q, o), kalshiSideText(q, `Not ${o}`)];
    expect(side("Highest sustained wind speed in Chicago", "21 mph or higher")).toEqual(["21 mph or higher", "Below 21 mph"]);
    expect(side("US gas prices this week", "Above 3.1600")).toEqual(["Above $3.16", "$3.16 or below"]);
    expect(side("Jose Altuve Career Regular Season Hits", "2,850+ Hits")).toEqual(["2,850+ Hits", "Fewer than 2,850 Hits"]);
    expect(side("Where will it rain this weekend (Dec 26 - Dec 27)?", "Houston")).toEqual(["Houston", "Not Houston"]);
    expect(side("Will humans colonize Mars before 2050?", "Before 2050")).toEqual(["Yes", "No"]);
    expect(side("Super Ballon d'Or awarded before 2030", "Super Ballon d'Or awarded")).toEqual(["Yes", "No"]);
    expect(side("Will Deel or Rippling IPO first?", "Deel")).toEqual(["Deel", "Not Deel"]);
  });
});

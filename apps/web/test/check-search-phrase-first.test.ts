// Check a bet search: titles that hold the typed words together go first (Dec 24: "ohio state" listed Ohio vs Ball State above Ohio State).
import { describe, expect, it } from "vitest";
import { GET } from "@/app/api/check/search/route";
import { phraseFirst } from "@/lib/check/phrase-first";

const id = (s: string) => s;

describe("phraseFirst", () => {
  const rows = ["Ohio to win the 1st half (vs Ball State)", "Ohio to win, or lose by 16 or less (vs Ball State)", "Ohio State vs Nebraska: 67 or fewer points", "Ohio State to beat Nebraska"];
  it("the phrase as typed leads; the rest keep their order", () => {
    expect(phraseFirst(rows, "ohio state", id)).toEqual([rows[2], rows[3], rows[0], rows[1]]);
  });
  it("case, accents, punctuation and extra spaces don't matter", () => {
    expect(phraseFirst(["Real Sociedad vs Atlético Madrid", "Atletico to beat Real Madrid"], "  ATLETICO   madrid ", id)[0]).toBe("Real Sociedad vs Atlético Madrid");
    expect(phraseFirst(["St Louis at New York", "New-York Knicks to win"], "new york knicks", id)[0]).toBe("New-York Knicks to win");
  });
  it("whole words only: 'ohio state' is not found inside 'ohio statesmen'", () => {
    const r = ["Ohio Statesmen to win", "Ohio State to win"];
    expect(phraseFirst(r, "ohio state", id)).toEqual(["Ohio State to win", "Ohio Statesmen to win"]);
  });
  it("one word, or no title with the phrase: the order is untouched", () => {
    expect(phraseFirst(rows, "ohio", id)).toEqual(rows);
    expect(phraseFirst(rows, "state ohio", id)).toEqual(rows);
    expect(phraseFirst([], "ohio state", id)).toEqual([]);
  });
  it("never drops, adds or repeats a row", () => {
    const out = phraseFirst(rows, "ohio state", id);
    expect([...out].sort()).toEqual([...rows].sort());
  });
});

describe("GET /api/check/search orders by the phrase", () => {
  const get = async (q: string) => ((await (await GET(new Request(`http://localhost/api/check/search?q=${encodeURIComponent(q)}`))).json()).markets ?? []) as { question: string }[];
  it("still answers with at most 4 rows", async () => {
    for (const q of ["ohio state", "new york", "to win", "boston"]) expect((await get(q)).length).toBeLessThanOrEqual(4);
  });
  it("two words: once a row lacks the phrase, no later row has it", async () => {
    for (const q of ["ohio state", "new york", "san antonio", "los angeles", "boston college", "to win"]) {
      const has = (await get(q)).map((m) => ` ${m.question.toLowerCase().replace(/[^a-z0-9]+/g, " ")} `.includes(` ${q} `));
      expect(has.join(), q).toBe([...has].sort((a, b) => Number(b) - Number(a)).join());
    }
  });
  it("a short name leads with the team it stands for (Dec 31)", async () => {
    const lead = async (q: string) => (await get(q))[0]?.question;
    expect(await lead("ohio st")).toBe(await lead("ohio state"));
    for (const { question } of (await get("man u")).slice(0, 1)) expect(question).toContain("Manchester United");
  });
});

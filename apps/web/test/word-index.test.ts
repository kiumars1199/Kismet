// Dec 26: the search list used MiniSearch, which took about 7 s to go through 164,000 Kalshi bets. lib/search/wordIndex.ts must find the same bets
// with the same scores, so it is compared with MiniSearch here (a development dependency now) over the fixture's bets and many typed searches.
import MiniSearch from "minisearch";
import { expect, it } from "vitest";
import { tokenize } from "@/lib/search";
import { WordIndex, distance } from "@/lib/search/wordIndex";
import fixture from "./fixtures/markets.json";

const FIELDS = ["question", "event", "outcomes", "tags"] as const, BOOSTS = [3, 2, 2, 1];
const typo = (t: string) => (/\d/.test(t) ? 0 : t.length >= 9 ? 2 : t.length >= 5 ? 1 : 0);
const docs = (fixture as unknown as { markets: { question: string; event: string; sides: { outcome: string }[]; tags: string[] }[] }).markets
  .map((m, id) => ({ id, question: m.question, event: m.event, outcomes: m.sides.map((s) => s.outcome).join(" "), tags: m.tags.join(" ") }));

it("finds what MiniSearch finds, with the same scores: whole words, starts of words, typos, several words", () => {
  const mini = new MiniSearch({ fields: [...FIELDS], tokenize, searchOptions: { combineWith: "AND", prefix: true, boost: { question: 3, event: 2, outcomes: 2, tags: 1 } } });
  mini.addAll(docs);
  const own = new WordIndex(BOOSTS, tokenize);
  for (const d of docs) own.add(FIELDS.map((f) => d[f]));
  own.done();
  let seed = 7, hits = 0;
  const pick = (n: number) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
  for (let i = 0; i < 600; i++) {
    const all = tokenize(docs[pick(docs.length)]!.question);
    let words = Array.from({ length: 1 + pick(3) }, () => all[pick(all.length)]!);
    if (i % 3 === 0) words = words.map((w) => w.slice(0, Math.max(1, w.length - pick(4))));                                    // still typing
    if (i % 4 === 0) words = words.map((w) => { const k = pick(w.length); return `${w.slice(0, k)}${"qe"[pick(2)]}${w.slice(k + pick(2))}`; });   // a slip
    const q = words.join(" ");
    for (const fuzzy of [undefined, typo]) {
      const want = new Map(mini.search(q, fuzzy ? { fuzzy: (t: string) => fuzzy(t) || false } : {}).map((r) => [r.id as number, r.score]));
      const got = own.search(q, fuzzy);
      expect(got.length, `"${q}"`).toBe(want.size);
      for (const r of got) expect(r.score, `"${q}" bet ${r.doc}`).toBeCloseTo(want.get(r.doc)!, 6);
      expect(got.every((r, k) => !k || got[k - 1]!.score >= r.score), "best first").toBe(true);
      hits += got.length;
    }
  }
  expect(hits).toBeGreaterThan(1000);
});

it("counts the letters two words differ by, up to the most allowed", () => {
  for (const [a, b, max, d] of [["texans", "texans", 1, 0], ["texans", "texas", 1, 1], ["barcelna", "barcelona", 2, 1], ["cheifs", "chiefs", 1, 2], ["cheifs", "chiefs", 2, 2],
    ["kitten", "sitting", 2, 3], ["a", "abcd", 2, 3], ["abcdef", "bcdefg", 2, 2]] as const) expect(distance(a, b, max), `${a} ${b}`).toBe(d);
});

it("an empty list, an empty search, and a word said twice", () => {
  const none = new WordIndex([1], tokenize).done();
  expect(none.search("chiefs", typo)).toEqual([]);
  expect(none.knows("chiefs", typo)).toBe(false);
  const one = new WordIndex([1], tokenize);
  one.add(["Chiefs at Broncos"]);
  one.add([""]);
  expect(one.done().search("")).toEqual([]);
  expect(one.search("chiefs chiefs").map((r) => r.doc)).toEqual([0]);
});

it("a word typed over and over is looked up once, and scores as MiniSearch has it (Dec 27)", () => {
  const mini = new MiniSearch({ fields: [...FIELDS], tokenize, searchOptions: { combineWith: "AND", prefix: true, boost: { question: 3, event: 2, outcomes: 2, tags: 1 } } });
  mini.addAll(docs);
  const own = new WordIndex(BOOSTS, tokenize);
  for (const d of docs) own.add(FIELDS.map((f) => d[f]));
  own.done();
  for (const q of ["will will", "will the will the will", "the will will"]) {
    const asked: string[] = [], got = own.search(q, (t) => { asked.push(t); return 0; }), want = new Map(mini.search(q).map((r) => [r.id as number, r.score]));
    expect(got.length, q).toBe(want.size);
    expect(got.length, q).toBeGreaterThan(0);
    for (const r of got) expect(r.score, q).toBeCloseTo(want.get(r.doc)!, 6);
    expect(asked.length, q).toBe(new Set(tokenize(q)).size);
  }
});

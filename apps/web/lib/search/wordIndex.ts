// The word index behind lib/search/index.ts (Dec 26). It answers exactly as MiniSearch 7.2 did for the searches Kismet makes (every word must
// match, as a prefix or with a typo; BM25+ with field boosts): test/word-index.test.ts compares the two. MiniSearch took about 7 s to index the
// 164,000 Kalshi bets, and the first search after every new scan waited for it, with everyone else on that server. Kalshi's texts repeat
// (one title for a whole ladder, one team in many bets), so here each distinct text is split into words once, and a word's bets are plain lists.

/** Weights and BM25+ constants, MiniSearch's defaults. */
const PREFIX = 0.375, FUZZY = 0.45, K = 1.2, B = 0.7, D = 0.5;

export type Fuzzy = (term: string) => number;   // letters a word may be off by; 0 = none

/** Edit distance, or `max` + 1 when it is more than `max` (1 or 2 here). */
export function distance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let s = 0, x = a.length, y = b.length;
  while (s < x && s < y && a.charCodeAt(s) === b.charCodeAt(s)) s++;
  while (x > s && y > s && a.charCodeAt(x - 1) === b.charCodeAt(y - 1)) { x--; y--; }
  const n = x - s, m = y - s;
  if (!n || !m) return n + m;
  if (max === 1) return n === 1 && m === 1 ? 1 : 2;
  let row = Array.from({ length: m + 1 }, (_, j) => j);
  for (let i = 1; i <= n; i++) {
    const next = [i];
    let least = i;
    for (let j = 1; j <= m; j++) {
      const v = Math.min(row[j]! + 1, next[j - 1]! + 1, row[j - 1]! + (a.charCodeAt(s + i - 1) === b.charCodeAt(s + j - 1) ? 0 : 1));
      next.push(v);
      if (v < least) least = v;
    }
    if (least > max) return max + 1;
    row = next;
  }
  return row[m]!;
}

export class WordIndex {
  private readonly ids = new Map<string, number>();
  private readonly words: string[] = [];
  private readonly byLength: number[][] = [];
  /** [word * fields + field] → the documents holding it, in order; a word twice in a field is there twice. */
  private readonly lists: (number[] | undefined)[] = [];
  private readonly lengths: number[][];   // per field: how many different words each document has
  private readonly totals: number[];
  private texts = new Map<string, { words: number[]; unique: number }>();
  private count = 0;

  /** `also`: more words a text is found by, beside its own; `whole`: words that are not the beginning of a longer one (lib/search/spelling.ts). */
  constructor(private readonly boosts: readonly number[], private readonly tokenize: (s: string) => string[], private readonly also: (s: string) => string[] = () => [], private readonly whole: ReadonlySet<string> = new Set()) {
    this.lengths = boosts.map(() => []);
    this.totals = boosts.map(() => 0);
  }

  /** Adds the next document (0, 1, 2...): one text per field, in the order of `boosts`. */
  add(fields: readonly string[]): void {
    const doc = this.count++, n = this.boosts.length;
    for (let f = 0; f < n; f++) {
      const t = this.split(fields[f]!);
      this.lengths[f]!.push(t.unique);
      this.totals[f]! += t.unique;
      for (const w of t.words) (this.lists[w * n + f] ??= []).push(doc);
    }
  }
  /** Every document is in: let go of what only adding needed. */
  done(): this { this.texts = new Map(); return this; }

  private split(text: string) {
    let hit = this.texts.get(text);
    if (!hit) {
      const words = [...this.tokenize(text), ...this.also(text)].map((w) => {
        let id = this.ids.get(w);
        if (id === undefined) {
          this.ids.set(w, (id = this.words.length));
          this.words.push(w);
          (this.byLength[w.length] ??= []).push(id);
        }
        return id;
      });
      this.texts.set(text, (hit = { words, unique: new Set(words).size }));
    }
    return hit;
  }

  /** The indexed words a typed word stands for, with what each is worth: itself, longer words starting with it, words a typo away. */
  private *meant(term: string, fuzzy: number): Generator<[number, number]> {
    const own = this.ids.get(term);
    if (own !== undefined) yield [own, 1];
    for (let len = term.length + 1; len < this.byLength.length && !this.whole.has(term); len++) {
      for (const id of this.byLength[len] ?? []) if (this.words[id]!.startsWith(term)) yield [id, PREFIX * len / (len + 0.3 * (len - term.length))];
    }
    if (!fuzzy) return;
    for (let len = Math.max(1, term.length - fuzzy); len <= term.length + fuzzy; len++) {
      for (const id of this.byLength[len] ?? []) {
        if (id === own || this.words[id]!.startsWith(term)) continue;
        const d = distance(term, this.words[id]!, fuzzy);
        if (d <= fuzzy) yield [id, FUZZY * len / (len + d)];
      }
    }
  }

  /** Is there any word this one can stand for? */
  knows(term: string, fuzzy: Fuzzy): boolean { return !this.meant(term, fuzzy(term)).next().done; }

  /** The documents that have `word` itself, not only a longer word that starts with it. */
  holding(word: string): Set<number> {
    const id = this.ids.get(word), n = this.boosts.length, out = new Set<number>();
    if (id !== undefined) for (let f = 0; f < n; f++) for (const doc of this.lists[id * n + f] ?? []) out.add(doc);
    return out;
  }

  /** The documents that match every word of `q`, best first. */
  search(q: string, fuzzy?: Fuzzy): { doc: number; score: number }[] {
    const terms = this.tokenize(q), n = this.boosts.length;
    let found: Map<number, number> | undefined;
    // A word typed again finds the same bets, and counts again: worked out once, or "over under over under..." took 4.7 s for 160,000 bets (Dec 27).
    // In the order of each word's last place, which decides bets that score the same.
    const repeats = new Map<string, number>();
    for (const term of terms) { const n = repeats.get(term) ?? 0; repeats.delete(term); repeats.set(term, n + 1); }
    for (const [term, typed] of repeats) {
      const score = new Map<number, number>();
      for (const [word, weight] of this.meant(term, fuzzy?.(term) ?? 0)) {
        for (let f = 0; f < n; f++) {
          const list = this.lists[word * n + f];
          if (!list) continue;
          let docs = 0;
          for (let i = 0; i < list.length; i++) if (list[i] !== list[i - 1]) docs++;
          const rare = Math.log(1 + (this.count - docs + 0.5) / (docs + 0.5)) * weight * this.boosts[f]! * typed;
          const lengths = this.lengths[f]!, average = this.totals[f]! / this.count;
          for (let i = 0; i < list.length;) {
            const doc = list[i]!;
            let times = 1;
            while (list[i + times] === doc) times++;
            i += times;
            if (found && !found.has(doc)) continue;
            score.set(doc, (score.get(doc) ?? 0) + rare * (D + times * (K + 1) / (times + K * (1 - B + B * lengths[doc]! / average))));
          }
        }
      }
      if (found) for (const [doc, s] of score) score.set(doc, s + found.get(doc)!);
      found = score;
      if (!found.size) return [];
    }
    const quality = repeats.size;
    return [...(found ?? [])].map(([doc, s]) => ({ doc, score: s * quality })).sort((a, b) => b.score - a.score);
  }
}

// Dec 23: the light theme had no amber of its own, so warnings ("Only ~$1 available at this price") were 2.1:1 on white.
// Every text colour reads at 4.5:1 or better (WCAG AA) on every plain background of its theme, amber also on its own 10% tint.
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

const css = readFileSync("app/globals.css", "utf8");
const vars = (from: string) => {
  const i = css.indexOf(from), block = css.slice(i, css.indexOf("\n}", i));
  return Object.fromEntries([...block.matchAll(/--([\w-]+): (#[0-9a-f]{6})\b/gi)].map((m) => [m[1]!, m[2]!]));
};
const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const lum = (c: number[]) => { const [r, g, b] = c.map((v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!; };
const ratio = (a: number[], b: number[]) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x! + 0.05) / (y! + 0.05); };

const dark = vars(":root"), light = { ...dark, ...vars('[data-theme="light"]') };
it.each([["dark", dark], ["light", light]])("%s theme: every text colour is readable", (_, t) => {
  for (const bg of ["background", "surface", "raised"]) {
    for (const fg of ["text", "muted", "soft", "accent", "positive", "negative", "warning"])
      expect(ratio(rgb(t[fg]!), rgb(t[bg]!)), `${fg} ${t[fg]} on ${bg} ${t[bg]}`).toBeGreaterThanOrEqual(4.5);
    const tint = rgb(t[bg]!).map((v, i) => v * 0.9 + rgb(t.warning!)[i]! * 0.1);
    expect(ratio(rgb(t.warning!), tint), `warning on its tint over ${bg}`).toBeGreaterThanOrEqual(4.5);
  }
});

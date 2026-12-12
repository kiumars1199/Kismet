// Spaces between a tag (or a {…} child) and a {/* comment */} on the same line are a real text node in the server
// HTML. The client tree did not always have it, and the home page threw React #418 (hydration mismatch) and re-rendered
// the whole document on some loads (prod, Dec 12). Keep comments on their own line or touching the tag.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const walk = (d: string): string[] =>
  readdirSync(d).flatMap((n) => {
    const p = join(d, n);
    return statSync(p).isDirectory() ? (n === "node_modules" ? [] : walk(p)) : p.endsWith(".tsx") && !p.includes(".test.") ? [p] : [];
  });

describe("no stray text before JSX comments", () => {
  it("app/ and components/ have none", () => {
    const bad = ["app", "components"].flatMap(walk).flatMap((f) =>
      readFileSync(f, "utf8").split("\n").flatMap((l, i) => (/[>}][ \t]+\{\/\*/.test(l) ? [`${f}:${i + 1}`] : [])));
    expect(bad).toEqual([]);
  });
});

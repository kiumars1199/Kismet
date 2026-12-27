// Dec 27: an iPhone's autocorrect changed players' names in some search boxes, and a password shown with "Show" got a capital first letter.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

const files = ["components", "app"].flatMap((d) => (readdirSync(d, { recursive: true }) as string[]).filter((f) => f.endsWith(".tsx")).map((f) => join(d, f)));
/** Each <input …> of a file, up to its own "/>". */
const inputs = (f: string) => readFileSync(f, "utf8").match(/<input\b[\s\S]*?\/>/g) ?? [];

it("every search box and every password box leaves what is typed alone", () => {
  const bad: string[] = [];
  let seen = 0;
  for (const f of files) for (const tag of inputs(f)) {
    const password = /autoComplete=(?:"(?:new|current)-password"|\{mode)/.test(tag), search = /type="search"|enterKeyHint="search"/.test(tag);
    if (!password && !search) continue;
    seen++;
    if (!/autoCorrect="off"/.test(tag) || !/spellCheck=\{false\}/.test(tag) || (password && !/autoCapitalize="none"/.test(tag))) bad.push(`${f}: ${tag.replace(/\s+/g, " ").slice(0, 90)}`);
  }
  expect(seen).toBeGreaterThan(10);
  expect(bad).toEqual([]);
});

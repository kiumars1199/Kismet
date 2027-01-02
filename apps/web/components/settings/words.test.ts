// Dec 23: Settings spoke of a "market drawer", "chips on the screener" and "where pages support it".
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
it("Settings uses plain words", () => {
  const src = readFileSync(new URL("./SettingsForm.tsx", import.meta.url), "utf8");
  const words = [...src.matchAll(/(?:sub|title)=(?:"([^"]+)"|\{`([^`]+)`\})/g)].map((m) => m[1] ?? m[2]).join("\n");
  expect(words).toContain("How much you usually bet");
  expect(words).not.toMatch(/drawer|screener|venue|pin chips|where pages support|JSON|inbox/i);
});

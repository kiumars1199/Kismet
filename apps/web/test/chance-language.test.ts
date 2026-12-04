// M7: chance language. The pages and cards M7 reworded say "chance to win" and "pays 1.47x", never "estimated return".
// (The per-bet return figure on a validated pick's card and detail is still there: see docs/launch/later.md.)
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const web = join(__dirname, "..");
const FILES = [
  "app/about/page.tsx", "app/markets/page.tsx", "app/disclaimer/page.tsx", "app/tools/page.tsx", "app/ext/connect/page.tsx", "app/m/[id]/page.tsx",
  "components/settings/SettingsForm.tsx", "components/watch/MyList.tsx", "components/combo/SuggestedCombos.tsx", "components/combo/ComboTray.tsx",
  "components/trade/TradeTicket.tsx", "components/check/CheckClient.tsx",
];

describe("no 'estimated return' in the reworded copy", () => {
  for (const f of FILES) {
    it(f, () => {
      const code = readFileSync(join(web, f), "utf8").split("\n").filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join("\n");
      expect(code).not.toMatch(/estimated returns?/i);
    });
  }
  it("the /m/<id> share description is chance language", () => {
    const src = readFileSync(join(web, "app/m/[id]/page.tsx"), "utf8");
    expect(src).toContain("chance to win");
    expect(src).not.toMatch(/sideRet/);
  });
});

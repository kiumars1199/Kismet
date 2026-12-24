// Dec 24: a tap shows the page's own title at once, the one the page then has, under the name the Menu gave it.
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MENU_LINKS } from "@/components/shell/nav";

const titles = Object.fromEntries(readdirSync("app", { withFileTypes: true }).filter((d) => d.isDirectory()).flatMap((d) => {
  try { const t = /<PageSkeleton title="([^"]+)"/.exec(readFileSync(`app/${d.name}/loading.tsx`, "utf8"))?.[1]; return t ? [[`/${d.name}`, t]] : []; } catch { return []; }
}));

describe("the title shown while a page loads", () => {
  it("is there for every signed-in page of the Menu that has a loading screen", () => {
    expect(Object.keys(titles).sort()).toEqual(["/account", "/alerts", "/bets", "/dashboards", "/markets", "/settings", "/status", "/tools", "/watchlist"]);
  });
  it("is the Menu's name for the page", () => {
    for (const { href, label } of MENU_LINKS) if (titles[href]) expect(titles[href], href).toBe(label);
  });
  it("is the title the page itself prints", () => {
    const src: Record<string, string> = { "/markets": "components/screener/MarketsScreener.tsx", "/watchlist": "components/watch/MyList.tsx", "/alerts": "components/alerts/AlertsView.tsx", "/bets": "app/bets/page.tsx",
      "/tools": "app/tools/page.tsx", "/account": "app/account/page.tsx", "/status": "app/status/page.tsx", "/dashboards": "components/dashboards/Dashboards.tsx" };
    for (const [href, f] of Object.entries(src)) expect(readFileSync(f, "utf8"), href).toMatch(new RegExp(`(<h1[^>]*>|title=")${titles[href]}`));
  });
});

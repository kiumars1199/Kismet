// Audit run 2 fail 6: Lighthouse mobile performance >= 90 on /, /about and /pricing. The wins were keeping the
// site-wide hosts and telemetry out of first paint and hydration. These source checks keep them out.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const src = (p: string) => readFileSync(path.resolve(import.meta.dirname, "..", p), "utf8");
const HOSTS = ["DrawerHost", "Shortcuts", "TicketHost", "TrayGate", "AlertGate", "AuthBoot", "DisplayEffects"];

describe("first-load JS budget", () => {
  it("the root layout mounts the site-wide hosts only through LazyHosts", () => {
    const layout = src("app/layout.tsx");
    expect(layout).toMatch(/<LazyHosts \/>/);
    for (const h of HOSTS) expect(layout, h).not.toMatch(new RegExp(`import \\{[^}]*\\b${h}\\b`));
  });

  it("LazyHosts loads every host with next/dynamic and no SSR", () => {
    const lazy = src("components/shell/LazyHosts.tsx");
    expect(lazy).not.toMatch(/^import (?!dynamic from "next\/dynamic")/m);
    for (const h of HOSTS) {
      expect(lazy, h).toMatch(new RegExp(`const ${h} = dynamic\\(\\(\\) => again\\(\\(\\) => import\\([^)]*\\)\\)\\.then\\(\\(m\\) => m\\.${h}\\), \\{ ssr: false \\}\\)`));
      expect(lazy, h).toMatch(new RegExp(`<${h} />`));
    }
  });

  // Audit run 3 fail 5: cards, the header bell and the screeners imported drawerHref from DrawerHost, which put
  // MarketDetail in every page's first load. Only DrawerGate loads DrawerHost, lazily, when ?m is set.
  it("no module imports DrawerHost statically; DrawerGate loads it only for ?m", () => {
    const root = path.resolve(import.meta.dirname, "..");
    const bad: string[] = [];
    const walk = (d: string) => {
      for (const e of readdirSync(d, { withFileTypes: true })) {
        const p = path.join(d, e.name);
        if (e.isDirectory()) walk(p);
        else if (/\.tsx?$/.test(e.name) && /^import [^;]*from "(@\/components\/market|\.)\/DrawerHost"/m.test(readFileSync(p, "utf8"))) bad.push(path.relative(root, p));
      }
    };
    for (const d of ["app", "components", "lib"]) walk(path.join(root, d));
    expect(bad).toEqual([]);
    const gate = src("components/market/DrawerGate.tsx");
    expect(gate).toMatch(/dynamic\(\(\) => import\("\.\/DrawerHost"\)/);
    expect(gate).toMatch(/useSearchParams\(\)\.(has|get)\("m"\)/);   // T-276: get, to send a signed-out ?m to sign-up
  });

  // Dec 23: My bets and event pages carried the chart library (365 kB of script) for charts most visits never show, and Today fetches My bets ahead.
  it("My bets and event pages load the chart library only when a chart shows", () => {
    for (const f of ["components/journal/JournalView.tsx", "components/screener/EventView.tsx"]) {
      expect(src(f), f).not.toMatch(/from "recharts"/);
      expect(src(f), f).not.toMatch(/^import [^;]*(JournalCharts|\.\/BucketChart)"/m);
    }
  });

  // Dec 26: one line of text came from a file that needs the whole topic list, and the front page and Sign up load "Check a bet" ahead of the tap.
  it("Check a bet doesn't download the topic list", () => {
    const root = path.resolve(import.meta.dirname, "..");
    const from = new Map<string, string>([["components/check/CheckClient.tsx", ""]]);
    for (const f of from.keys()) {
      for (const [, names, spec] of src(f).matchAll(/^(?:import|export) (?!type\b)([^;]*?) ?from "([^"]+)"/gm)) {
        if (/^\{[^}]*\}$/.test(names!) && names!.slice(1, -1).split(",").every((n) => !n.trim() || n.trim().startsWith("type "))) continue;
        const at = spec!.startsWith("@/") ? spec!.slice(2) : spec!.startsWith(".") ? path.join(path.dirname(f), spec!) : null;
        const file = at && [".ts", ".tsx", "/index.ts", "/index.tsx"].map((x) => at + x).find((x) => existsSync(path.join(root, x)));
        if (file && !from.has(file)) from.set(file, f);
      }
    }
    expect(from.size).toBeGreaterThan(20);   // the walk works
    expect(from.get("lib/taxonomy.ts"), "imported by").toBeUndefined();
  });

  it("Sentry and PostHog start when the page is idle, not at load", () => {
    const boot = src("instrumentation-client.ts");
    expect(boot).not.toMatch(/^import .*@sentry\/nextjs/m);
    expect(boot).toMatch(/requestIdleCallback/);
    expect(boot).toMatch(/whenIdle\(\(\) => \{[\s\S]*import\("@sentry\/nextjs"\)[\s\S]*initAnalytics\(\)[\s\S]*\}\);/);
  });
});

// Jan 1: a single dropped request for one of the site-wide helpers replaced the whole page with the error screen.
describe("a helper whose code did not arrive is asked for again", () => {
  it("twice more, then the failure goes on as before", async () => {
    const { again } = await import("@/components/shell/LazyHosts");
    let n = 0;
    expect(await again(() => (++n < 3 ? Promise.reject(new Error("dropped")) : Promise.resolve("here")), [1, 1])).toBe("here");
    expect(n).toBe(3);
    n = 0;
    expect(await again(() => { n++; return Promise.resolve("first time"); }, [1, 1])).toBe("first time");
    expect(n).toBe(1);
    n = 0;
    await expect(again(() => { n++; return Promise.reject(new Error("gone")); }, [1, 1])).rejects.toThrow("gone");
    expect(n).toBe(3);
  });
});

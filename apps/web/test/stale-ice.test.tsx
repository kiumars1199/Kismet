// M7: the stale-price banner and the freshness dot use the Ice palette: no amber (--warning) or red (--negative) accent.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { StaleBanner } from "@/components/screener/States";
import { FreshnessPill } from "@/components/header/FreshnessPill";

const AGO = (h: number) => Math.floor(Date.now() / 1000) - h * 3600;
const OFF_PALETTE = /warning|negative|amber|F59E0B|f59e0b/;

describe("stale banner", () => {
  it("renders nothing while fresh", () => expect(renderToStaticMarkup(createElement(StaleBanner, { scannedAt: AGO(0.1) }))).toBe(""));
  for (const compact of [true, false]) {
    it(`${compact ? "compact" : "full"}: ice border, ice-tinted background, no amber`, () => {
      const html = renderToStaticMarkup(createElement(StaleBanner, { scannedAt: AGO(4), compact }));
      expect(html).toContain("accent-border");
      expect(html).toContain("bg-accent-bg");
      expect(html).not.toMatch(OFF_PALETTE);
    });
  }
});

describe("freshness pill", () => {
  for (const [h, level] of [[0.1, "fresh"], [4, "amber"], [8, "red"]] as const) {
    it(`${level}: no amber or red`, () => {
      const html = renderToStaticMarkup(createElement(FreshnessPill, { scannedAt: AGO(h) }));
      expect(html).toContain(`data-level="${level}"`);
      expect(html.replace(/data-level="[a-z]+"/, "")).not.toMatch(OFF_PALETTE);
    });
  }
});

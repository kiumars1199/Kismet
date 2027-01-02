// /favicon.ico (Dec 24): the address answered with the whole "Page not found" page (17 KB of HTML). Browsers and link-preview tools that
// don't take the SVG icon ask for it by default, and lib/notify.ts names it as the icon of a browser notification.
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("app/favicon.ico", () => {
  const file = readFileSync(path.resolve(__dirname, "../app/favicon.ico"));
  it("is an ICO file holding 16, 32 and 48 px", () => {
    expect([file.readUInt16LE(0), file.readUInt16LE(2)]).toEqual([0, 1]);   // reserved, type 1 = icon
    const n = file.readUInt16LE(4);
    const sizes = Array.from({ length: n }, (_, i) => file.readUInt8(6 + i * 16) || 256).sort((a, b) => a - b);
    expect(sizes).toEqual([16, 32, 48]);
  });
  it("is small", () => expect(file.length).toBeLessThan(15_000));
  it("the notification icon and the signed-out allow-list still name this address", () => {
    const src = (f: string) => readFileSync(path.resolve(__dirname, "..", f), "utf8");
    expect(src("lib/notify.ts")).toContain('icon: "/favicon.ico"');
    expect(src("lib/auth/public-paths.ts")).toContain('"/favicon.ico"');
  });
});

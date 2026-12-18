// M7: one accent (Ice #8CCBFF) and Inter Tight in the emails and the share images. No emerald, no Space Grotesk.
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { AUTH_EMAILS, authEmailHtml, layout } from "@/lib/email/templates";

const web = join(__dirname, "..");
const read = (p: string) => readFileSync(join(web, p), "utf8");
const EMERALD = /#10b981|#34d399|#059669|#0b0f0d|emerald/i;

describe("emails use the Ice palette", () => {
  it("the shared layout: ice accent and button, ice-dark text on it, Inter Tight heading, no emerald", () => {
    const { html } = layout("Hi", ["a line"], { href: "https://x.test", label: "Open" }, null, "why");
    expect(html).toContain("#8CCBFF");
    expect(html).toContain("background:#8CCBFF;color:#06121D");
    expect(html).toContain("Inter Tight");
    expect(html).not.toMatch(EMERALD);
  });
  for (const kind of Object.keys(AUTH_EMAILS) as (keyof typeof AUTH_EMAILS)[]) {
    it(`auth email ${kind} has no emerald`, () => expect(authEmailHtml(kind)).not.toMatch(EMERALD));
  }
  it("the committed Supabase templates and the digest template carry no emerald", () => {
    for (const k of Object.keys(AUTH_EMAILS)) expect(readFileSync(join(web, "../../supabase/templates", `${k}.html`), "utf8")).not.toMatch(EMERALD);
    expect(read("lib/email/digest-templates.ts")).not.toMatch(EMERALD);
  });
});

describe("share images use Inter Tight", () => {
  it("no image source names Space Grotesk, and the font file they load exists", () => {
    for (const f of ["app/_brand.tsx", "app/opengraph-image.tsx", "app/api/og/bet/[id]/route.tsx"]) expect(read(f)).not.toMatch(/Space ?Grotesk/);
    expect(read("app/_brand.tsx")).toContain("app/InterTight-Bold.ttf");
    expect(existsSync(join(web, "app/InterTight-Bold.ttf"))).toBe(true);
    expect(existsSync(join(web, "app/SpaceGrotesk-Bold.ttf"))).toBe(false);
  });
});

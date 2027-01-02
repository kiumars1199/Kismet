// Every page in the sitemap names its one address (Dec 25). The homepage, How it works, Status and Sign up had none, so the same page under
// an invite or campaign link (/?ref=…, /signup?next=…) could be indexed as a separate copy. Read from the source: a new sitemap page
// without one fails here.
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import sitemap from "@/app/sitemap";
import { SIGNUP_METADATA, signupMetadata } from "@/lib/teaser";

const root = path.resolve(import.meta.dirname, "..");
const pages = sitemap().map((e) => new URL(e.url).pathname.replace(/\/$/, "") || "/");

describe("canonical addresses", () => {
  it("the sitemap still lists the pages this test is about", () => {
    for (const p of ["/", "/about", "/status", "/signup", "/pricing", "/check"]) expect(pages).toContain(p);
  });
  for (const p of pages) {
    it(`${p} names itself as its one address`, () => {
      if (p === "/signup") return expect(SIGNUP_METADATA.alternates.canonical).toBe("/signup");   // its metadata is worked out per link (below)
      const src = readFileSync(path.join(root, "app", p === "/" ? "" : p.slice(1), "page.tsx"), "utf8");
      expect(src).toContain(`alternates: { canonical: "${p}" }`);
    });
  }
  it("Sign up under any ordinary link is still the one Sign up page", async () => {
    expect((await signupMetadata("/pricing?start=pro_monthly")).alternates?.canonical).toBe("/signup");
    expect((await signupMetadata("/")).alternates?.canonical).toBe("/signup");
  });
});

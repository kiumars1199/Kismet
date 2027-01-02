// Jan 2: a fault on our server (a 500 or 502 page) on the new-password forms said "Check your connection and try again."
import { describe, expect, it } from "vitest";
import { OUR_SIDE, failureWords } from "@/lib/auth/our-side";

const FALLBACK = "Couldn't save it. Check your connection and try again.";
describe("what a failed request says", () => {
  it("a 5xx with no words of its own: our side, not their connection", async () => {
    for (const status of [500, 502, 503]) expect(await failureWords(new Response("<html>bad</html>", { status }), FALLBACK)).toBe(`Couldn't save it. ${OUR_SIDE}`);
  });
  it("the server's own words win, whatever the status", async () => {
    expect(await failureWords(Response.json({ error: "That link has expired." }, { status: 400 }), FALLBACK)).toBe("That link has expired.");
    expect(await failureWords(Response.json({ error: "It's us." }, { status: 503 }), FALLBACK)).toBe("It's us.");
  });
  it("no answer, or another page in the way: the fallback as it is", async () => {
    expect(await failureWords(null, FALLBACK)).toBe(FALLBACK);
    expect(await failureWords(undefined, FALLBACK)).toBe(FALLBACK);
    expect(await failureWords(new Response("<html>Forbidden</html>", { status: 403 }), FALLBACK)).toBe(FALLBACK);
  });
  it("both new-password forms use it", async () => {
    const { readFileSync } = await import("node:fs");
    for (const f of ["components/auth/ResetForm.tsx", "components/auth/ResetAgain.tsx", "components/auth/LoginForm.tsx"]) expect(readFileSync(f, "utf8"), f).toContain("failureWords");
  });
});

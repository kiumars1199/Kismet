import { describe, expect, it } from "vitest";
import { refusedText } from "@/components/check/CheckClient";

describe("/check says what to do when a request is refused (audit, Dec 12)", () => {
  it("401 and 403 get their own line; anything else keeps the generic one", () => {
    expect(refusedText(401)).toMatch(/Log in again/);
    expect(refusedText(403)).toMatch(/Reload the page/);
    expect(refusedText(500)).toBeNull();
  });
});

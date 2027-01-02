import { describe, expect, it } from "vitest";
import { pagePath } from "./pagePath";

describe("pagePath", () => {
  it("reads a ready-made signed-out page as the address the visitor opened", () => {
    expect(pagePath("/signed-out/signup")).toBe("/signup");
    expect(pagePath("/signed-out/login")).toBe("/login");
    expect(pagePath("/signed-out/check")).toBe("/check");
  });
  it("reads a signed-in twin the same way", () => expect(pagePath("/signed-in/pricing")).toBe("/pricing"));
  it('reads the ready-made home "/index" as "/"', () => expect(pagePath("/index")).toBe("/"));
  it("keeps every other path", () => {
    for (const p of ["/", "/signup", "/pricing", "/m/123", "/signed-outside", "/index/x"]) expect(pagePath(p)).toBe(p);
  });
  it("answers an empty path for none", () => {
    expect(pagePath(null)).toBe("");
    expect(pagePath(undefined)).toBe("");
  });
});

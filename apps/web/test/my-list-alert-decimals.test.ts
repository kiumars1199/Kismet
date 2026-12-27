import { expect, test } from "vitest";
import { typedPercent } from "@/components/watch/MyList";

// Dec 27: the box dropped the dot, so 7.5 became 75 and the alert went off at once.
test("My list's alert box keeps a tenth, and takes a comma for a dot", () => {
  expect(typedPercent("7.5")).toBe("7.5");
  expect(typedPercent("96,5")).toBe("96.5");
  expect(typedPercent("7.")).toBe("7.");   // still typing
  expect(typedPercent("7.55")).toBe("7.5");
  expect(typedPercent("1.2.3")).toBe("1.2");
  expect(typedPercent("40%")).toBe("40");
  expect(typedPercent("400")).toBe("40");
  expect(typedPercent("")).toBe("");
});

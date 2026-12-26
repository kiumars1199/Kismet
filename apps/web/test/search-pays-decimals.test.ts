import { expect, it } from "vitest";
import { hitPays } from "@/components/search/SearchCombobox";

it("the header's search prints a payout as the bet's own card does", () => {
  expect(hitPays({ id: "kalshi:KXFED-1", pays: 1.2468 })).toBe("1.25x");
  expect(hitPays({ id: "kalshi:KXFED-1", pays: 1.0412 })).toBe("1.04x");
  expect(hitPays({ id: "kalshi:KXFED-1", pays: 20.83 })).toBe("20.83x");
  expect(hitPays({ id: "123", pays: 1.3449 })).toBe("1.34x");
  expect(hitPays({ id: "123", pays: null })).toBe("—");
});

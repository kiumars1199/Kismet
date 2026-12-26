// @vitest-environment jsdom
// Check a bet on a phone (Dec 23): the box took what the keyboard "fixed" (a ticker or a team's short name autocorrected, a first letter
// capitalised inside a link) and its big key read "return". It asks for the Search key and for the words as typed, like the header search.
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/me", () => ({ useMe: () => null }));
vi.mock("@/components/journal/LogBetButton", () => ({ LogBetButton: () => null }));
vi.mock("@/components/check/HowToBet", () => ({ HowToBet: () => null }));

import { CheckClient } from "@/components/check/CheckClient";

afterEach(cleanup);

it("the Check box: Search key, no autocorrect, no auto-capitals, no spell check", () => {
  const { container } = render(<CheckClient />);
  const box = container.querySelector("#check-q")!;
  expect(box.getAttribute("enterkeyhint")).toBe("search");
  expect(box.getAttribute("autocapitalize")).toBe("none");
  expect(box.getAttribute("autocorrect")).toBe("off");
  expect(box.getAttribute("spellcheck")).toBe("false");
});

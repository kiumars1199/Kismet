// @vitest-environment jsdom
// Dec 23: My bets, My list and Alerts said "none yet" while the account was still loading, and for the whole visit when it could not be loaded.
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { expect, it, vi } from "vitest";

vi.mock("@/lib/config", async (orig) => ({ ...(await orig<object>()), demoFlag: () => false }));
const { StoreNotice } = await import("@/components/auth/StoreNotice");
const { getLocalRepo, setRepo, storeFailed, storeState } = await import("@/lib/repo");
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it("says loading, then failed with a way to try again, and nothing once the rows are there", () => {
  const el = createElement(StoreNotice, { what: "your bets" });
  expect(renderToString(el)).toContain("Loading ");
  const box = document.body.appendChild(document.createElement("div"));
  const root = createRoot(box);
  act(() => root.render(el));
  expect(box.textContent).toBe("Loading your bets…");
  act(() => storeFailed());
  expect(storeState()).toBe("failed");
  expect(box.textContent).toContain("We couldn't load your bets. Nothing is lost: it's saved in your account.");
  expect(box.querySelector("button")?.textContent).toBe("Try again");
  act(() => setRepo(getLocalRepo()));   // a later load that works
  expect(box.textContent).toBe("");
  act(() => root.unmount());
});

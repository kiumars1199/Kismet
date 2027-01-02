// @vitest-environment jsdom
// Dec 28: a new dashboard name typed and then cancelled was back in the box the next time, a tap on Save away from being used.
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

HTMLDialogElement.prototype.showModal ??= function () { this.open = true; };
HTMLDialogElement.prototype.close ??= function () { this.open = false; };
const board = { id: "d1", name: "Sundays", layout: [], position: 0 };
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {} }), usePathname: () => "/dashboards/d1", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/repo/hooks", async (real) => ({ ...(await real<object>()), useCollection: (c: string) => (c === "dashboards" ? [board] : []), useStoreState: () => "ready" }));
const { DashboardView } = await import("@/components/dashboards/Dashboards");
afterEach(cleanup);

it("the rename box opens on the name the dashboard has", () => {
  render(<DashboardView id="d1" />);
  const open = () => fireEvent.click(screen.getByRole("button", { name: "Rename" }));
  const box = () => screen.getByLabelText("Name") as HTMLInputElement;
  open();
  fireEvent.change(box(), { target: { value: "asdf" } });
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  open();
  expect(box().value).toBe("Sundays");
});

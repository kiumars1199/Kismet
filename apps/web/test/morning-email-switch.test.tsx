// @vitest-environment jsdom
// The morning email could only be switched on during the first setup, and off from the email itself (Dec 25). Now also on Alerts, on every plan.
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { MorningEmail } from "@/components/alerts/MorningEmail";
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });
const sw = () => screen.getByRole("switch", { hidden: true });
const checked = () => sw().getAttribute("aria-checked");

it("shows what is saved, and a tap saves the other", async () => {
  const sent: unknown[] = [];
  vi.stubGlobal("fetch", vi.fn(async (_u: string, i?: RequestInit) => { if (i?.method !== "POST") return json({ on: true }); sent.push(JSON.parse(String(i.body))); return json({ on: false }); }));
  render(<MorningEmail />);
  await waitFor(() => expect(checked()).toBe("true"));
  await act(async () => { fireEvent.click(sw()); });
  expect(checked()).toBe("false");
  expect(sent).toEqual([{ on: false }]);
  expect(screen.queryByRole("alert")).toBeNull();
});

it("a save that fails goes back and says so", async () => {
  vi.stubGlobal("fetch", vi.fn(async (_u: string, i?: RequestInit) => (i?.method === "POST" ? json({}, 500) : json({ on: false }))));
  render(<MorningEmail />);
  await waitFor(() => expect(sw().parentElement!.className).not.toContain("invisible"));
  await act(async () => { fireEvent.click(sw()); });
  await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("Couldn't save that. Try again."));
  expect(checked()).toBe("false");
});

it("not known: never shown as off; Try again asks again", async () => {
  let up = false;
  vi.stubGlobal("fetch", vi.fn(async () => (up ? json({ on: true }) : json({ error: "x" }, 500))));
  render(<MorningEmail />);
  await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("Couldn't load this switch."));
  expect(screen.queryByRole("switch", { hidden: true })).toBeNull();
  up = true;
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Try again" })); });
  await waitFor(() => expect(checked()).toBe("true"));
});

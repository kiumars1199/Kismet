// @vitest-environment jsdom
// Dec 24: a pause or an account deletion whose answer never came said it failed, though it may have gone through.
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh, push: vi.fn() }) }));
import { DeleteAccount } from "@/components/auth/AccountActions";
import { PauseCard } from "@/components/account/PauseCard";

HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true; };
HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.open = false; };
afterEach(() => { cleanup(); vi.unstubAllGlobals(); refresh.mockClear(); });
const offline = () => vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new TypeError("Load failed"))));
const refused = () => vi.stubGlobal("fetch", vi.fn(async () => Response.json({ error: "Not today." }, { status: 500 })));

function del() {
  render(<DeleteAccount email="a@b.c" />);
  fireEvent.click(screen.getByText("Delete account…"));
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "a@b.c" } });
  fireEvent.click([...document.querySelectorAll("dialog button")].find((b) => /^Delete/.test(b.textContent ?? ""))!);
}
it("deleting, no answer: it may already be deleted", async () => { offline(); del(); expect(await screen.findByText(/it may already be deleted/)).toBeTruthy(); });
it("deleting, refused: the server's reason", async () => { refused(); del(); expect(await screen.findByText("Not today.")).toBeTruthy(); });

function pause() {
  render(<PauseCard />);
  fireEvent.click(screen.getByTestId("pause-24h"));
  const go = screen.getAllByRole("button").filter((b) => !/^(24 hours|7 days|30 days|Cancel|Not now)$/.test(b.textContent ?? "")).at(-1)!;
  fireEvent.click(go);
}
it("a pause, no answer: it looks again instead of saying it didn't start", async () => { offline(); pause(); expect(await screen.findByText(/We didn't hear back/)).toBeTruthy(); expect(refresh).toHaveBeenCalled(); });
it("a pause, refused: the server's reason", async () => { refused(); pause(); expect(await screen.findByText("Not today.")).toBeTruthy(); });

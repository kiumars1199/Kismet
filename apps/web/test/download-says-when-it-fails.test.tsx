// @vitest-environment jsdom
// Dec 26: Account → Download my data was a plain link. When the file could not be made, a phone saved the error as the "file".
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { DownloadData, fileName } from "@/components/account/DownloadData";

let saved: { name: string; href: string }[] = [];
const answer = (r: () => Response | Promise<Response>) => vi.stubGlobal("fetch", vi.fn(async () => r()));
beforeEach(() => {
  saved = [];
  URL.createObjectURL = vi.fn(() => "blob:file");
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) { saved.push({ name: this.download, href: this.getAttribute("href")! }); });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });
const tap = () => fireEvent.click(screen.getByRole("link", { name: /Download/ }));

it("the file can't be made: says so in words, saves nothing, and the button works again", async () => {
  answer(() => new Response(JSON.stringify({ error: "Couldn't prepare your export. Try again." }), { status: 503 }));
  render(<DownloadData />);
  tap();
  expect((await screen.findByRole("alert")).textContent).toBe("Couldn't prepare your export. Try again.");
  expect(saved).toEqual([]);
  expect(screen.getByRole("link", { name: "Download (JSON file)" })).toBeTruthy();
});
it("no connection: its own words", async () => {
  answer(() => { throw new TypeError("Failed to fetch"); });
  render(<DownloadData />);
  tap();
  expect((await screen.findByRole("alert")).textContent).toBe("Couldn't prepare your download. Try again.");
});
it("the file is made: saved under the server's name, no message; a second try clears an old message", async () => {
  answer(() => new Response("{}", { status: 503 }));
  render(<DownloadData />);
  tap();
  await screen.findByRole("alert");
  answer(() => new Response('{"a":1}', { status: 200, headers: { "Content-Disposition": 'attachment; filename="kismet-export-2026-12-26.json"' } }));
  tap();
  await waitFor(() => expect(saved).toEqual([{ name: "kismet-export-2026-12-26.json", href: "blob:file" }]));
  expect(screen.queryByRole("alert")).toBeNull();
});
it("says it is working while it waits, and a second tap does not ask twice", async () => {
  let done!: (r: Response) => void;
  const f = vi.fn(() => new Promise<Response>((r) => { done = r; }));
  vi.stubGlobal("fetch", f);
  render(<DownloadData />);
  tap();
  expect(await screen.findByText("Preparing your file…")).toBeTruthy();
  fireEvent.click(screen.getByText("Preparing your file…"));
  expect(f).toHaveBeenCalledTimes(1);
  done(new Response("{}", { status: 200 }));
  await waitFor(() => expect(saved).toHaveLength(1));
});
it("it is still a link to the file: works with scripts off, and in a browser that can't save from the page", () => {
  render(<DownloadData />);
  const a = screen.getByRole("link", { name: "Download (JSON file)" });
  expect(a.getAttribute("href")).toBe("/api/account/export");
  expect(a.hasAttribute("download")).toBe(true);
});
it("the file's name: the server's, else today's date", () => {
  expect(fileName('attachment; filename="kismet-export-2026-12-26.json"')).toBe("kismet-export-2026-12-26.json");
  expect(fileName(null, new Date("2026-12-27T10:00:00Z"))).toBe("kismet-export-2026-12-27.json");
  expect(fileName('attachment; filename="../../x"', new Date("2026-12-27T10:00:00Z"))).toBe("kismet-export-2026-12-27.json");
});

// @vitest-environment jsdom
// After deleting an account the homepage (/?deleted=1) said nothing at all (Dec 27).
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { DELETED_TEXT, DeletedNotice } from "@/components/landing/DeletedNotice";

afterEach(() => { cleanup(); window.history.replaceState(null, "", "/"); });

it("at /?deleted=1 it says the account is deleted, in a status region", () => {
  window.history.replaceState(null, "", "/?deleted=1");
  render(<DeletedNotice />);
  const note = screen.getByRole("status");
  expect(note.textContent).toBe(DELETED_TEXT);
  expect(note.className).not.toContain("hidden");
});

it.each(["/", "/?deleted=0", "/?deleted", "/?x=deleted"])("at %s it shows nothing and takes no room", (path) => {
  window.history.replaceState(null, "", path);
  render(<DeletedNotice />);
  const note = screen.getByTestId("deleted-notice");
  expect(note.textContent).toBe("");
  expect(note.className).toBe("hidden");
});

it("promises nothing it can't know: no word about money back", () => {
  expect(DELETED_TEXT).not.toMatch(/refund|money back/i);
});

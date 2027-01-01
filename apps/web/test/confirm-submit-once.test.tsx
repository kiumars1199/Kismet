// @vitest-environment jsdom
// The emailed-link page's button (Jan 1): a double tap sent the one-time code twice, and the second send failed as "That link didn't
// work" with the link spent. One send per page, and the button says it is working.
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { SIGNING_IN, SubmitOnce } from "@/components/auth/SubmitOnce";

afterEach(cleanup);
const page = (tick = false) => {
  const sent = vi.fn((e: Event) => e.preventDefault());
  render(<form onSubmit={(e) => sent(e.nativeEvent)}>{tick && <input type="checkbox" required aria-label="18" />}<SubmitOnce className="b" testId="go">Sign in</SubmitOnce></form>);
  return { sent, button: () => screen.getByTestId("go") };
};

it("sends once however often it is tapped, and says it is working", () => {
  const { sent, button } = page();
  fireEvent.click(button()); fireEvent.click(button()); fireEvent.click(button());
  expect(sent).toHaveBeenCalledTimes(1);
  expect(button().textContent).toBe(SIGNING_IN);
  expect(button().getAttribute("aria-disabled")).toBe("true");
  expect((button() as HTMLButtonElement).disabled, "never disabled: some browsers then drop the send itself").toBe(false);
});
it("an unticked box is not a send: after ticking, the tap works", () => {
  const { sent, button } = page(true);
  fireEvent.click(button());
  expect(sent).not.toHaveBeenCalled();
  expect(button().textContent).toBe("Sign in");
  fireEvent.click(screen.getByLabelText("18"));
  fireEvent.click(button());
  expect(sent).toHaveBeenCalledTimes(1);
});
it("back on the page from the browser's memory, the button works again", () => {
  const { sent, button } = page();
  fireEvent.click(button());
  const back = new Event("pageshow"); Object.defineProperty(back, "persisted", { value: true });
  fireEvent(window, back);
  expect(button().textContent).toBe("Sign in");
  fireEvent.click(button());
  expect(sent).toHaveBeenCalledTimes(2);
});

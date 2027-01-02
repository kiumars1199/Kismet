// @vitest-environment jsdom
// "Forgot password?" said "we sent a reset link" whatever happened to the request, except for two refusals. With no connection the request
// never left the phone, and the person waited for an email nobody had asked for (Dec 25). It says so now, and offers no "Open Gmail".
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { LoginForm, OUR_SIDE, RESET_NOT_SENT, RESET_SENT } from "@/components/auth/LoginForm";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams("") }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const forgot = (answer: () => Promise<Response>) => {
  vi.stubGlobal("fetch", vi.fn(answer));
  render(<LoginForm mode="login" next="/" />);
  const box = screen.getByLabelText("Email") as HTMLInputElement;
  box.checkValidity = () => true;
  fireEvent.change(box, { target: { value: "someone@gmail.com" } });
  fireEvent.click(screen.getByRole("button", { name: "Forgot password?" }));
};
const said = () => screen.getAllByRole("alert").map((a) => a.textContent).join(" | ");

it("no connection: it was not sent, and the page says so", async () => {
  forgot(() => Promise.reject(new TypeError("Failed to fetch")));
  await waitFor(() => expect(said()).toContain(RESET_NOT_SENT));
  expect(screen.queryByText(RESET_SENT)).toBeNull();
  expect(screen.queryByTestId("open-inbox")).toBeNull();   // no "Open Gmail" for an email that is not coming
  expect((screen.getByRole("button", { name: "Forgot password?" }) as HTMLButtonElement).disabled).toBe(false);   // and they can try again
});

it.each([500, 502, 503])("the server failed (%i): not sent either", async (status) => {
  forgot(() => Promise.resolve(new Response("<html>bad gateway</html>", { status })));
  // Jan 2: our server answered, so the person's connection is not blamed for it
  await waitFor(() => expect(said()).toContain(`Couldn't send the reset link. ${OUR_SIDE}`));
  expect(said()).not.toContain("Check your connection");
  expect(screen.queryByText(RESET_SENT)).toBeNull();
});

it("a refusal keeps the server's own words", async () => {
  forgot(() => Promise.resolve(Response.json({ error: "Too many reset emails. Try again in an hour." }, { status: 429 })));
  await waitFor(() => expect(said()).toContain("Too many reset emails. Try again in an hour."));
  expect(screen.queryByText(RESET_SENT)).toBeNull();
});

it("sent: the same line as before, with the inbox button", async () => {
  forgot(() => Promise.resolve(Response.json({ ok: true })));
  await screen.findByText(RESET_SENT);
  expect(screen.getByRole("link", { name: "Open Gmail" })).toBeTruthy();
  expect(screen.queryByText(RESET_NOT_SENT)).toBeNull();
});

it("after a failure, a second try that works shows 'sent' and clears the failure", async () => {
  let n = 0;
  forgot(() => (n++ === 0 ? Promise.reject(new TypeError("Failed to fetch")) : Promise.resolve(Response.json({ ok: true }))));
  await waitFor(() => expect(said()).toContain(RESET_NOT_SENT));
  fireEvent.click(screen.getByRole("button", { name: "Forgot password?" }));
  await screen.findByText(RESET_SENT);
  expect(screen.queryByText(RESET_NOT_SENT)).toBeNull();
});

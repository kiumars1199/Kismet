// @vitest-environment jsdom
// The plain /signup and /login are ready-made pages: while they are made, usePathname() reads "/signed-out/signup". The header must
// draw the same links then as in the browser ("/signup"), or React throws the server's page away on every load (error #418, Dec 23).
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

let path = "/";
vi.mock("next/navigation", () => ({ usePathname: () => path, useRouter: () => ({ push: () => {} }) }));
vi.mock("@/lib/me", () => ({ useMe: () => null, headerView: () => null }));
vi.mock("@/components/shell/AccountMenu", () => ({ AccountMenu: () => null }));

import { AccountLink } from "./AccountLink";
afterEach(cleanup);

const links = () => screen.queryAllByRole("link").map((a) => a.textContent);

it.each([
  ["/signup", ["Log in"]],
  ["/signed-out/signup", ["Log in"]],
  ["/login", ["Sign up"]],
  ["/signed-out/login", ["Sign up"]],
  ["/signed-out/check", ["Log in", "Sign up"]],
  ["/index", ["Log in", "Sign up"]],
])("%s shows %j, the same while the page is made as in the browser", (p, want) => {
  path = p;
  render(<AccountLink signedOutHint />);
  expect(links()).toEqual(want);
});

// "Log in" comes back to the page it was tapped on (Dec 28): it went to Today, so a member stopped at the free-check limit lost the bet.
it.each([
  ["/signed-out/check", "/login?next=%2Fcheck"],
  ["/pricing", "/login?next=%2Fpricing"],
  ["/m/6417673", "/login?next=%2Fm%2F6417673"],
  ["/index", "/login"],                 // the homepage: after logging in that is Today anyway
  ["/signup", "/login"],                // nothing on a sign-in page to come back to
  ["/reset-password", "/login"],
  ["/onboarding", "/login"],
])("on %s, Log in leads to %s", (p, want) => {
  path = p;
  render(<AccountLink signedOutHint />);
  expect(screen.getByRole("link", { name: "Log in" }).getAttribute("href")).toBe(want);
});

// @vitest-environment jsdom
// "kismet" is also an ordinary word. A browser translating the page may turn the logo into its own word for "fate", so the logo is marked
// as a name to leave alone (Dec 25).
import { expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => ({ push: vi.fn(), prefetch: vi.fn() }), useSearchParams: () => new URLSearchParams() }));
vi.mock("next/link", () => ({ default: ({ children, href, prefetch: _p, ...rest }: { children: React.ReactNode; href: string; prefetch?: boolean } & Record<string, unknown>) => <a href={href} {...rest}>{children}</a> }));

afterEach(cleanup);

it("the logo is marked as not to be translated, and still links home", async () => {
  const { Logo } = await import("@/components/shell/Header");
  render(<Logo />);
  const logo = screen.getByRole("link", { name: "Kismet" });
  expect(logo.getAttribute("translate")).toBe("no");
  expect(logo.getAttribute("href")).toBe("/");
});

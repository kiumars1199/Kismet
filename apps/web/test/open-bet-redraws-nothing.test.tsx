// @vitest-environment jsdom
// Dec 31: opening a bet changes the address, and each of All bets' 194 cards read the address while drawing: all of them were drawn before the bet showed, 0.65 s on a slow phone.
import { beforeEach, expect, it, vi } from "vitest";

const went = vi.hoisted(() => [] as string[]);
vi.mock("@/lib/softNav", () => ({ softNav: (to: string) => { went.push(to); history.pushState(null, "", to); } }));
// no stand-in for next/navigation: a card that read the address while drawing would get null here
const { useOpenDrawer } = await import("@/components/market/drawer");
beforeEach(() => { went.length = 0; history.replaceState(null, "", "/markets?q=lakers&x0=1.5"); });

it("opens over the list with the filters it has when tapped, and closing takes only the bet away", () => {
  const { open, close } = useOpenDrawer();   // no hook inside: it can be called anywhere
  open("12", 1);
  expect(went.at(-1)).toBe("/markets?q=lakers&x0=1.5&m=12&side=1");
  open("34");
  expect(went.at(-1)).toBe("/markets?q=lakers&x0=1.5&m=34");
  close();
  expect(went.at(-1)).toBe("/markets?q=lakers&x0=1.5");
  history.replaceState(null, "", "/results?m=5&side=0");
  close();
  expect(went.at(-1)).toBe("/results");
});
it("is the same for every card, so a card is never drawn again for it", () => expect(useOpenDrawer()).toBe(useOpenDrawer()));

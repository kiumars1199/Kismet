// @vitest-environment jsdom
// F11 review: Free sees ONE upsell per list (not one per card); the slot is reserved until the plan is known (CLS).
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Market, Side } from "@/lib/types";
afterEach(cleanup);

let ent = { known: true, can: (_: string) => false };
vi.mock("@/lib/entitlements", () => ({ useEntitlements: () => ent }));
let mine: object[] = [];
vi.mock("@/lib/repo/hooks", () => ({ useProfile: () => ({ default_stake_usd: 100 }), usePicked: (_: string, pick: (rows: unknown[]) => unknown) => pick(mine) }));
// Dec 22: tapped before the account loaded, the button shows the $100 default; what is logged must be the account's own stake
let loaded = () => {};
const insert = vi.fn(async (r: object) => ({ id: "j1", ...r }));
const update = vi.fn(async (_id: string, _p: { shares: number }) => ({}));
const remove = vi.fn(async (_id: string) => {});
vi.mock("@/lib/repo", () => ({ storeReady: () => new Promise<void>((r) => { loaded = r; }), getRepo: () => ({ profileSnapshot: () => ({ default_stake_usd: 25 }), journal: { insert, update, remove } }) }));
const { LogBetButton, LogUpsell } = await import("./LogBetButton");
const target = { id: "m1", question: "Q?", category: "sports", niche: "nfl", side_index: 0 as const, outcome: "Yes", win_prob: 0.7 };

describe("LogBetButton", () => {
  it("Free: a card shows nothing; the list shows one upsell", () => {
    ent = { known: true, can: () => false };
    const { container } = render(<>{[1, 2, 3].map((i) => <LogBetButton key={i} target={target} price={0.6} />)}<LogUpsell /></>);
    expect(screen.getAllByTestId("log-bet-upgrade")).toHaveLength(1);
    expect(container.querySelector('[data-testid="log-bet"]')).toBeNull();
  });
  it("plan unknown: a fixed-height slot, no button and no upsell", () => {
    ent = { known: false, can: () => false };
    render(<><LogBetButton target={target} price={0.6} /><LogUpsell /></>);
    expect(screen.getByTestId("log-bet-slot").className).toContain("min-h-11");
    expect(screen.queryByTestId("log-bet-upgrade")).toBeNull();
  });
  it("the unknown-plan slot is hidden by CSS when the server says the plan is Free (<body data-tier=free>), so a Free card never reserves it", () => {
    ent = { known: false, can: () => false };
    render(<LogBetButton target={target} price={0.6} />);
    expect(screen.getByTestId("log-bet-slot").className).toContain("[[data-tier=free]_&]:hidden");
  });
  it("Pro: the button, from a checker target (no Market needed)", () => {
    ent = { known: true, can: () => true };
    render(<><LogBetButton target={target} price={0.6} stakeUsd={50} /><LogUpsell /></>);
    expect(screen.getByTestId("log-bet").getAttribute("aria-label")).toContain("$50");
    expect(screen.queryByTestId("log-bet-upgrade")).toBeNull();
  });
  // Dec 31: an iPhone reading the screen said "log $10 on Not Tie", the same words on every soccer card
  it("read aloud, it names the bet as its card does, before and after it is logged", () => {
    ent = { known: true, can: () => true };
    const draw = { ...target, id: "kalshi:KXEPLGAME-27JAN02ARSIPS-TIE", question: "Arsenal vs Ipswich Town", niche: "soccer", side_index: 1 as const, outcome: "Not Tie" };
    render(<LogBetButton target={draw} price={0.89} stakeUsd={10} />);
    expect(screen.getByRole("button", { name: "I placed this: Arsenal vs Ipswich Town: not a draw, $10 at 89%" })).toBeTruthy();
    cleanup();
    mine = [{ market_id: draw.id, side_index: 1, result: null, shares: 10, price: 0.9, fee: 0.1 }];
    render(<LogBetButton target={draw} price={0.89} stakeUsd={10} />);
    expect(screen.getByRole("button", { name: "Add another $10 in My bets: Arsenal vs Ipswich Town: not a draw" }).textContent).toBe("Add another");
    mine = [];
  });
  it("tapped before the account loads: logs the user's own stake once it has", async () => {
    ent = { known: true, can: () => true };
    render(<LogBetButton target={target} price={0.6} />);
    screen.getByTestId("log-bet").click();
    expect(insert).not.toHaveBeenCalled();
    loaded();
    expect((await screen.findByTestId("log-bet-done")).textContent).toContain("Logged $25");
    const { price, shares, fee } = insert.mock.calls[0]![0] as { price: number; shares: number; fee: number };
    expect(shares * (price + fee)).toBeCloseTo(25, 6);
  });

  const tap = async () => {
    ent = { known: true, can: () => true };
    render(<LogBetButton target={target} price={0.6} />);
    screen.getByTestId("log-bet").click();
    await act(async () => loaded());
  };
  // Dec 23: a bettor whose default is $100 and who bet $12.50 fixes it right there, and "Logged" doesn't wait for the server
  it("says Logged before the save is back; Change amount then keeps the price and changes what was bet", async () => {
    let done = (_: { id: string }) => {};
    insert.mockImplementationOnce((() => new Promise((r) => { done = r; })) as never);
    await tap();
    expect(screen.getByRole("status").textContent).toBe("Logged $25 at 60%.");
    fireEvent.click(screen.getByTestId("log-bet-change"));
    const box = screen.getByLabelText("Amount you bet, in dollars") as HTMLInputElement;
    expect(box.value).toBe("25");
    fireEvent.change(box, { target: { value: "" } });
    expect((screen.getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(box, { target: { value: "12.5" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByRole("status").textContent).toBe("Logged $12.50 at 60%.");
    expect(update).not.toHaveBeenCalled();
    await act(async () => done({ id: "j7" }));
    const { price, fee } = insert.mock.calls.at(-1)![0] as { price: number; fee: number };
    await waitFor(() => expect(update).toHaveBeenCalledWith("j7", { shares: 12.5 / (price + fee) }));
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    await waitFor(() => expect(remove).toHaveBeenCalledWith("j7"));
    expect(screen.getByTestId("log-bet")).toBeTruthy();
  });
  it("a save that fails gives the button back and says so; a failed change puts the old amount back", async () => {
    insert.mockImplementationOnce(async () => { throw new Error("offline"); });
    await tap();
    expect((await screen.findByRole("alert")).textContent).toContain("Couldn't save");
    expect(screen.getByTestId("log-bet")).toBeTruthy();
    cleanup();
    update.mockImplementationOnce(async () => { throw new Error("offline"); });
    await tap();
    fireEvent.click(screen.getByTestId("log-bet-change"));
    fireEvent.change(screen.getByLabelText("Amount you bet, in dollars"), { target: { value: "40" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await screen.findByRole("alert");
    expect(screen.getByRole("status").textContent).toBe("Logged $25 at 60%.");
  });
  // Dec 25: after a reload the button was back as if the bet had never been logged, and a second tap logged it twice
  it("a bet logged before says so, with its total; only the same side, and only while it is open", () => {
    ent = { known: true, can: () => true };
    const row = (o: object) => ({ market_id: "m1", side_index: 0, result: null, shares: 100, price: 0.58, fee: 0.02, ...o });
    mine = [row({}), row({ shares: 50 })];
    render(<LogBetButton target={target} price={0.6} />);
    expect(screen.getByRole("link", { name: "In My bets · $90" }).getAttribute("href")).toBe("/bets");
    expect(screen.queryByTestId("log-bet")).toBeNull();
    expect(screen.getByTestId("log-bet-again").textContent).toBe("Add another");
    for (const other of [{ side_index: 1 }, { result: "won" }, { market_id: "m2" }]) {
      cleanup();
      mine = [row(other)];
      render(<LogBetButton target={target} price={0.6} />);
      expect(screen.getByTestId("log-bet")).toBeTruthy();
    }
    mine = [];
  });
  // Dec 28: a bet's page switches between its two sides; "Logged $25 at 60%." for one stood over the other, and Undo took the first away
  it("the other side of the same bet starts afresh: no Logged, no Undo", async () => {
    ent = { known: true, can: () => true };
    const market = { id: "m1", question: "Q?", category: "sports", niche: "nfl", sides: [] } as unknown as Market;
    const side = (side_index: 0 | 1, ask: number) => ({ side_index, outcome: side_index ? "No" : "Yes", ask, win_prob: 0.6 }) as unknown as Side;
    const { rerender } = render(<LogBetButton market={market} side={side(0, 0.6)} price={0.6} />);
    screen.getByTestId("log-bet").click();
    await act(async () => loaded());
    rerender(<LogBetButton market={market} side={side(0, 0.61)} price={0.61} />);   // the same side at a new price: still logged
    expect(screen.getByRole("status").textContent).toBe("Logged $25 at 60%.");
    rerender(<LogBetButton market={market} side={side(1, 0.45)} price={0.45} />);
    expect(screen.queryByTestId("log-bet-done")).toBeNull();
    expect(screen.getByTestId("log-bet").getAttribute("aria-label")).toContain("I placed this: No Q, $100 at 45%");
  });
});

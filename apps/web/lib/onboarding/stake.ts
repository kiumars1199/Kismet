// The usual bet of an account that has not been through setup. A new account's row says $100, which nobody chose: "I placed this" on a
// card saying "$10 → $10.99" saved a $100 bet (Dec 31). Until an amount is picked, setup shows $10, the amount every card counts with,
// and whoever marks setup as done (its last step, "Skip setup", or the reminder on Today being dismissed) saves that $10.
import { currentMe } from "@/lib/me";
import { DEFAULT_PROFILE } from "@/lib/repo/types";

export const UNCHOSEN = 100;
export const neverChosen = (p: { onboarded_at: string | null; default_stake_usd: number }) => !p.onboarded_at && p.default_stake_usd === UNCHOSEN;

/** $100 is also an amount a person can pick. That they did was kept only while the page stayed open (Jan 1): $100 tapped, then a reload
 *  or a return the next day, and setup lit $10 and saved it over their choice at the end. Kept in the browser now, with the account that
 *  chose: a second new account on the same phone would have got the first one's $100 as its own choice. */
const PICKED_KEY = "me:v1:stake_picked";
const mark = () => `1:${currentMe()?.user?.id ?? ""}`;
export function stakeWasPicked(): boolean {
  try { return localStorage.getItem(PICKED_KEY) === mark(); } catch { return false; }
}
export function rememberStakePicked(on: boolean): void {
  try { if (on) localStorage.setItem(PICKED_KEY, mark()); else localStorage.removeItem(PICKED_KEY); } catch { /* storage off */ }
}

/** What to add to the save that marks setup as done. */
export const stakeAtDone = (p: { onboarded_at: string | null; default_stake_usd: number }, picked: boolean): { default_stake_usd?: number } =>
  !picked && !stakeWasPicked() && neverChosen(p) ? { default_stake_usd: DEFAULT_PROFILE.default_stake_usd } : {};

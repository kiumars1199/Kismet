// The switch between the two checkers, the width of the page: where you are, and the other one (Marc, Dec 24: the way to the parlay
// checker was small writing). It was on Check a bet only, so a tap on "Parlay" opened a page where the switch was gone and nothing
// in the page led back. Both pages show it now. The links keep their full names for screen readers: "Check a parlay", "Check one bet". Each name holds the words on
// screen: it was "Check a bet" for the link that reads "One bet", so saying "tap One bet" to voice control found nothing (Dec 26).
import { LinkPending } from "@/components/shell/LinkPending";
import Link from "next/link";

// Which one you are on reads at a glance (Dec 28, visual review): the page you were on was a dim pill and the other one was in the accent
// colour, so "Parlay" looked like the one selected. Now as the side buttons of a result, and the Monthly / Yearly switch on Pricing: the
// accent marks where you are, and the other is plain.
const HERE = "flex min-h-11 items-center justify-center rounded-[10px] border border-accent bg-accent-bg text-[15px] font-semibold text-accent";
const THERE = "flex min-h-11 items-center justify-center rounded-[10px] border border-transparent text-[15px] font-semibold text-soft hover:bg-raised hover:text-text";

export function CheckSwitch({ on }: { on: "bet" | "parlay" }) {
  return (
    <nav aria-label="Check one bet or a parlay" data-testid="check-switch" className="mt-3 grid grid-cols-2 gap-1 rounded-[14px] border border-border bg-surface p-1">
      {on === "bet"
        ? <span aria-current="page" className={HERE}>One bet</span>
        : <Link href="/check" aria-label="Check one bet" className={THERE}>One bet<LinkPending late /></Link>}
      {on === "parlay"
        ? <span aria-current="page" className={HERE}>Parlay</span>
        : <Link href="/check/combo" aria-label="Check a parlay" className={THERE}>Parlay<LinkPending late /></Link>}
    </nav>
  );
}

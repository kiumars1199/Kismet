// The switch between the two checkers, the width of the page: where you are, and the other one (Marc, Dec 24: the way to the parlay
// checker was small writing). It was on Check a bet only, so a tap on "Parlay" opened a page where the switch was gone and nothing
// in the page led back. Both pages show it now. The links keep their full names for screen readers: "Check a parlay", "Check one bet". Each name holds the words on
// screen: it was "Check a bet" for the link that reads "One bet", so saying "tap One bet" to voice control found nothing (Dec 26).
import { LinkPending } from "@/components/shell/LinkPending";
import Link from "next/link";

const HERE = "flex min-h-11 items-center justify-center rounded-[10px] bg-raised text-[15px] font-semibold text-text";
const THERE = "flex min-h-11 items-center justify-center rounded-[10px] text-[15px] font-semibold text-accent-hover hover:bg-raised";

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

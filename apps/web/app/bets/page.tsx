// Owner: Lane D2 (T-37). UI v2 step 6: My bets is one short line, open bets, settled bets; the paper account is under More.
import { PageTitle } from "@/components/kit";
import { JournalView } from "@/components/journal/JournalView";
import { savedWhere } from "@/lib/saved-where";
import { KalshiPanel } from "@/components/trade/KalshiPanel";

export const metadata = { title: "My bets", robots: { index: false } };

export default function Page() {
  return (
    // a screen of its own, before and after the bets load: the foot of the page was in view and jumped when they landed (Dec 25)
    <div className="mx-auto flex min-h-[85svh] max-w-2xl flex-col gap-5">
      <PageTitle title="My bets" sub="Bets you logged, and how they did." />
      <JournalView more={<KalshiPanel />} foot={<p className="text-xs text-muted">{savedWhere().journal}</p>} />
    </div>
  );
}

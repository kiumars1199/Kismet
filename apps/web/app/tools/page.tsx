// Owner: Lane D2 (T-27).
import { PageTitle } from "@/components/kit";
import { Calculators } from "@/components/tools/Calculators";

export const metadata = { title: "Calculators", description: "What a bet pays after the fee, how often it has to win, and how much to bet." };

export default function Page() {
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      <PageTitle title="Calculators" sub="See what a bet pays before you place it, after the fee." />
      <Calculators />
    </div>
  );
}

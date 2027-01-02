// Combo checker (SPEC F2): 2 or more legs from any market (Free up to 3, Pro up to 4, Premium no limit), one combined chance, payout and score.
import { ComboClient } from "@/components/check/ComboClient";
import { CheckSwitch } from "@/components/check/CheckSwitch";
import { reservedLegs } from "@/lib/check/comboLegs";
import { parlayMetadata } from "@/lib/check/parlayPreview";

type Props = { searchParams: Promise<{ m?: string | string[]; legs?: string | string[] }> };
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export async function generateMetadata({ searchParams }: Props) {
  return { ...parlayMetadata(one((await searchParams).legs)), alternates: { canonical: "/check/combo" } };
}

export default async function Page({ searchParams }: Props) {
  // T-89c: the server knows a leg is coming when the URL carries one (?m=), so the legs list holds its height from the first paint
  // instead of growing after hydration. (Legs kept in this tab are not known to it: no cookie, so another tab can never reserve
  // space for legs this tab does not have.)
  const { m, legs } = await searchParams;
  const reserve = reservedLegs(one(m), one(legs));
  return (
    <div className="mx-auto flex w-full max-w-[760px] flex-col gap-5">
      <div>
        <h1 className="font-heading text-[28px] font-bold leading-tight">Parlay checker</h1>
        <p className="mt-1 text-[13px] leading-relaxed text-muted">Every bet has to win, so the payout is bigger and the chance is lower.</p>
        <CheckSwitch on="parlay" />
      </div>
      {/* no <Suspense>: everything is loaded already, and React would send its placeholder first and this in a late <template>: the page jumped (Dec 24) */}
      <ComboClient reserve={reserve} />
    </div>
  );
}

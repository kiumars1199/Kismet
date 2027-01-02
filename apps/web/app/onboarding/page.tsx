import { Onboarding } from "@/components/onboarding/Onboarding";
import { safeNext } from "@/lib/auth/server";
import { toSetup } from "@/lib/auth/after-signin";
import { kalshiDataEnabled } from "@/lib/kalshiCombo";

export const metadata = { title: "Get started", robots: { index: false } };

export default async function Page({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  const raw = (await searchParams).next;
  const next = safeNext(typeof raw === "string" ? raw : undefined, "");
  return <Onboarding venue={kalshiDataEnabled() ? "Kalshi" : "Polymarket"} next={next && !toSetup(next) ? next : undefined} />;   // never back to setup: lib/auth/after-signin
}

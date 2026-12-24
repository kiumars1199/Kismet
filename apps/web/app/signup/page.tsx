// Sign up (docs/19 P2, T-275, T-276): Google first, then email + password on one screen (the password tab creates the
// account, with email confirmation). Every signed-out page outside the public list lands here with ?next=.
import type { Metadata } from "next";
import { AuthPage } from "@/components/auth/AuthPage";
import { safeNext } from "@/lib/auth/server";
import { signupMetadata } from "@/lib/teaser";

export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<Record<string, string | undefined>> };

/** ?next=/m/<id> (a shared bet opened signed out): the tab and the link preview name the bet. Anything else: "Sign up free". */
export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  return signupMetadata(safeNext((await searchParams).next));
}

export default function Page({ searchParams }: Props) {
  return <AuthPage mode="signup" searchParams={searchParams} />;
}

// Test only (404 unless the e2e mock is on, like everything under /e2e-mock): a page that fails on the server until the cookie
// "page-ok=1" is there. It lets a browser test meet the 500 screen and see "Try again" recover (e2e-paid/error-try-again.spec.ts).
import { cookies } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { e2eMockOn } from "@/lib/e2e-mock";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false } };

export default async function Page({ searchParams }: { searchParams: Promise<{ start?: string }> }) {
  if (!e2eMockOn()) notFound();
  if ((await searchParams).start) return <Link href="/e2e-mock/page-fails" prefetch={false}>Open the page</Link>;
  if ((await cookies()).get("page-ok")?.value !== "1") throw new Error("this page fails on purpose (e2e)");
  return <p data-testid="page-fine">The page is fine now.</p>;
}

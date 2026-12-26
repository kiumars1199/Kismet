// 404 (T-76): same shell as every page, so the header, footer and disclaimer stay.
import Link from "next/link";
import { btnGhost, btnPrimary } from "@/components/kit/classes";   // not the kit: its client code would load on every page
import { KeepTitle } from "@/components/shell/KeepTitle";

export const metadata = { title: "Page not found", robots: { index: false } };

export default function NotFound() {
  return (
    <section className="mx-auto flex max-w-xl flex-col items-start gap-4 py-16 md:py-24">
      <KeepTitle title="Page not found · Kismet" />
      <p className="font-heading text-sm font-semibold tabular-nums text-accent">404</p>
      <h1 className="text-[32px] font-bold leading-[1.05] tracking-[-0.02em] md:text-[40px]">This page doesn&apos;t exist</h1>
      <p className="text-[15px] leading-relaxed text-muted">The link may be old, or the bet may have closed.</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <Link href="/" className={btnPrimary}>Go to Today</Link>
        <Link href="/check" className={btnGhost}>Check a bet</Link>{/* audit, Dec 12: /markets asked a signed-out visitor to sign up */}
      </div>
    </section>
  );
}

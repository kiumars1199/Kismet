// Contact (docs/14 §3, T-49): support email, response time, mailing address if provided. One button and the three things people write about most
// (Dec 24: it was laid out like the terms, with a "last updated" date and numbered headings around one small link).
import { ACCOUNT_VIA_LOGIN } from "@/lib/auth/public-paths";
import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight } from "@/components/kit/icons";
import { CopyAddress } from "@/components/legal/CopyAddress";
import { SupportEmail } from "@/components/legal/Legal";
import { SITE } from "@/lib/site";

export const dynamic = "force-static";   // T-295: prerendered + revalidated (lib/static-routes.ts); signed in: app/signed-in/contact
export const revalidate = 300;

export const metadata: Metadata = { title: "Contact", description: `How to reach the people behind ${SITE.name}.`, alternates: { canonical: "/contact" } };

const QUICK = [
  { href: ACCOUNT_VIA_LOGIN, title: "Change or cancel your plan", line: "On your account page, in a few taps" },
  { href: "/refunds", title: "Ask for a refund", line: "When you can get one, and how" },
  { href: "/status", title: "A price looks old", line: "When Kismet last read the prices" },
];

export default function Page() {
  return (
    <article className="mx-auto flex w-full max-w-[600px] flex-col gap-6 pb-10">
      <header className="flex flex-col gap-3">
        <h1 className="text-[32px] font-bold leading-[1.05] tracking-[-0.02em] md:text-[40px]">Contact</h1>
        <p className="text-[17px] leading-relaxed text-soft">A question, a bug or a billing problem: write to us. We reply within {SITE.responseTime}.</p>
      </header>
      <div className="flex flex-col gap-2">
        {!SITE.supportEmail.startsWith("[[") && (
          <a href={`mailto:${SITE.supportEmail}`} data-testid="contact-email" className="flex min-h-14 items-center justify-center rounded-xl bg-accent px-4 text-[17px] font-semibold text-on-accent hover:bg-accent-hover">Email us</a>
        )}
        <p className="text-center text-sm text-muted [&_a]:inline-flex [&_a]:min-h-11 [&_a]:items-center [&_a]:text-accent-hover"><SupportEmail /></p>
        {/* no mail app on this phone: "Email us" and the address above both open one, so the tap did nothing (Jan 1) */}
        {!SITE.supportEmail.startsWith("[[") && <CopyAddress email={SITE.supportEmail} />}
      </div>
      <section aria-labelledby="quick-h" className="flex flex-col gap-3">
        <h2 id="quick-h" className="text-lg font-semibold tracking-tight">Quicker than an email</h2>
        <ul className="overflow-hidden rounded-[18px] border border-border bg-surface">
          {QUICK.map((q) => (
            <li key={q.href} className="border-b border-border last:border-b-0">
              <Link href={q.href} className="flex min-h-14 items-center justify-between gap-3 px-4 py-3 hover:bg-muted-bg">
                <span className="flex flex-col"><span className="text-[15px] font-medium text-text">{q.title}</span><span className="text-[13px] text-muted">{q.line}</span></span>
                <ChevronRight size={16} aria-hidden="true" className="flex-none text-muted" />
              </Link>
            </li>
          ))}
        </ul>
      </section>
      {SITE.address && <address className="whitespace-pre-line text-sm not-italic text-muted">{SITE.address}</address>}
      <p className="text-sm text-muted">{SITE.name} is run by {SITE.operator}.</p>
    </article>
  );
}

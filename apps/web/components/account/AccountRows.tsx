"use client";
// UI v2 Account (docs/design/ui-v2/Account): the settings rows. Subtitles read the user's own data (their topics, their alerts), so
// this is a client component over the same repo the rest of the app uses; until it loads, each row shows its plain description.
import Link from "next/link";
import { useCollection, useProfile, useStoreState } from "@/lib/repo/hooks";
import { TAXONOMY } from "@/lib/taxonomy";

const Chevron = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="flex-none text-faint"><path d="M9 6l6 6-6 6" /></svg>
);

function Row({ href, title, sub, testId }: { href: string; title: string; sub: string; testId: string }) {
  return (
    <li className="border-b border-border">
      <Link href={href} data-testid={testId} className="flex min-h-[60px] items-center gap-3.5 py-2 hover:text-accent">
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="font-semibold">{title}</span>
          <span className="truncate text-[13px] text-faint">{sub}</span>
        </span>
        <Chevron />
      </Link>
    </li>
  );
}

export function AccountRows({ admin, supportEmail }: { admin: boolean; supportEmail: string }) {
  const profile = useProfile();
  const rules = useCollection("alert_rules");
  const store = useStoreState();   // "None on yet" only once the account's alerts are really there
  const topics = profile.favorite_topics.map((t) => TAXONOMY[t]?.label ?? t);
  const on = rules.filter((r) => r.enabled).length;
  return (
    <nav aria-label="Account settings">
      <ul className="flex flex-col">
        <Row href="/settings#topics" testId="row-sports" title="My sports and payouts"
          sub={topics.length ? topics.slice(0, 3).join(", ") + (topics.length > 3 ? ` +${topics.length - 3}` : "") : "Choose the sports you bet on"} />
        <Row href="/alerts" testId="row-alerts" title="Alerts" sub={on ? `${on} on` : store === "ready" ? "None on yet" : store === "loading" ? "Loading…" : "Turn alerts on or off"} />
        <Row href="/results" testId="row-results" title="Track record" sub="How our picks have done" />
        <Row href="#limits" testId="row-limits" title="Limits and breaks" sub="Take a break from Kismet for a day or more" />
        <Row href="/contact" testId="row-help" title="Help and contact" sub={supportEmail} />
        {admin && <Row href="/admin/share" testId="row-admin" title="Admin · Share Kismet" sub="QR code and sign-up links (admins only)" />}
      </ul>
    </nav>
  );
}

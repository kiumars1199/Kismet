// Signed-out view of /m/[id] and /event/[id] (T-276): title, category and closing time, then a sign-up prompt that
// returns here. Rendered on the server from lib/teaser.ts only, so the HTML carries no verdict or number from the model.
import Link from "next/link";
import { zonedTime } from "@/lib/zone";
import { TEASER_LINE, type Teaser } from "@/lib/teaser";
import { Breadcrumbs } from "@/components/shell/Breadcrumbs";
import { closesLine, formatCount, pct } from "@/lib/format";
import { FREE_BETS_PHRASE } from "@/lib/entitlements";

const WHEN = { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" } as const;

const words = (x: string) => x.toLowerCase().replace(/[.…]+$/g, "").replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter(Boolean);
/** The event line is often the title cut short ("Will Trump publicly insult someone on...?" under "Will Donald Trump publicly
 *  insult someone on November 26, 2026?"): hide it when at least 80% of its words appear in the title, in the same order. */
export function eventDuplicatesTitle(title: string, event: string): boolean {
  const a = words(title), b = words(event);
  if (!b.length) return true;
  if (a.join(" ").startsWith(b.join(" ")) || b.join(" ").startsWith(a.join(" "))) return true;   // one is a prefix of the other
  let from = 0, hit = 0;
  for (const w of b) {
    const j = a.indexOf(w, from);
    if (j >= 0) { hit++; from = j + 1; }
  }
  return hit / b.length >= 0.8;
}

/** `zone`: the visitor's (lib/zone-server.ts requestZone), null = unknown: Eastern time, labeled. */
export function TeaserView({ t, path, zone = null }: { t: Teaser; path: string; zone?: string | null }) {
  const closes = t.closes_at ? new Date(t.closes_at * 1000) : null;
  const next = encodeURIComponent(path);
  // The side this page is named and priced for (its link's own: /m/<id>?side=1 is "Bengals to beat Ravens"). "Check this bet" always
  // checked the first side: under the Bengals' name it opened the Ravens' check, and signed out that is the day's one free check (Jan 1).
  // …and only when the page really is named for it: a bet whose other side has no name we can work out keeps the first side's
  // name and price whatever the link says (lib/teaser.ts onSide), and the check must be the one for what is on the page (review, Jan 1).
  const side = /[?&]side=1(?:&|$)/.test(path) && t.on_side === 1 ? 1 : 0;
  return (
    <article className="mx-auto flex w-full max-w-[720px] flex-col gap-4 py-2 md:gap-6 md:py-10" data-testid="teaser">
      <header className="flex flex-col gap-2 md:gap-3">
        <Breadcrumbs items={[{ label: "Home", href: "/" }, { label: t.title }]} />
        <p className="text-xs font-medium uppercase tracking-wide text-muted">
          {t.category}{t.kind === "event" && t.markets ? ` · ${formatCount(t.markets)} ${t.markets === 1 ? "bet" : "bets"}` : ""}
        </p>
        <h1 className="text-balance text-[22px] font-bold leading-snug tracking-[-0.02em] md:text-[36px] md:leading-tight">{t.title}</h1>
        {t.event && !eventDuplicatesTitle(t.title, t.event) ? <p className="text-sm text-soft">{t.event}</p> : null}
        {closes ? (
          <p className="text-sm text-muted">
            <span data-testid="teaser-closes-in" className="font-medium text-soft">{closesLine(t.closes_at, Date.now(), true)}</span>
            {" · "}<time dateTime={closes.toISOString()}>{zonedTime(t.closes_at!, zone, WHEN)}</time>
          </p>
        ) : null}
        {t.kind === "market" && typeof t.price === "number" ? (
          <p className="text-sm text-muted" data-testid="teaser-price">
            Market price: {t.price_outcome ? `${t.price_outcome} ` : ""}<span className="font-semibold text-text">{pct(t.price)}</span>
          </p>
        ) : null}
      </header>
      <section className="flex flex-col gap-3 rounded-card border border-accent-border bg-accent-bg p-4 sm:gap-4 sm:p-6">
        <p className="text-base font-medium text-accent-soft sm:text-[17px]">{TEASER_LINE}</p>
        {t.kind === "market" ? (
          <p data-testid="teaser-verdict" className="rounded-input border border-accent-border px-4 py-3 text-sm text-accent-softer">
            <span aria-hidden>🔒</span> <span className="font-semibold text-accent-soft">The chance and the payout</span>: sign up to unlock them.
          </p>
        ) : null}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <Link href={`/signup?next=${next}`} className="inline-flex min-h-12 items-center justify-center rounded-input bg-accent px-6 font-semibold text-on-accent hover:bg-accent-hover">
            Sign up free
          </Link>
          <Link href={`/login?next=${next}`} className="inline-flex min-h-11 min-w-11 items-center justify-center px-3 text-sm font-medium text-accent-hover underline-offset-4 hover:underline">
            Log in
          </Link>
        </div>
        {/* T-wt2d: "Check this bet" beside "Add to parlay checker", one row of two 44 px links under Sign up free (quiet: the sign-up is the main action) */}
        {t.kind === "market" ? (
          <div data-testid="teaser-checks" className="flex flex-wrap items-center gap-x-5">
            <Link href={`/check?m=${encodeURIComponent(t.id)}&side=${side}`} className="inline-flex min-h-11 items-center text-sm font-medium text-muted underline underline-offset-4 hover:text-text">Check this bet</Link>
            <Link href={`/check/combo?m=${encodeURIComponent(t.id)}`} className="inline-flex min-h-11 items-center text-sm text-muted underline underline-offset-4 hover:text-text">Add to parlay checker</Link>
          </div>
        ) : null}
        <p className="text-sm leading-relaxed text-accent-softer">
          We show the chance and the price, after the fee. Free accounts get{" "}
          {FREE_BETS_PHRASE}, no card needed.
        </p>
      </section>
    </article>
  );
}

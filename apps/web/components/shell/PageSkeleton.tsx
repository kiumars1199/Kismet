// docs/OVERHAUL.md §C (signed-in pages): shown the instant a tab is tapped, while the server renders the page.
// min-h-[100svh]: the footer sits below the fold, so the swap for the real page does not shift it into view (CLS, F3 review).
// Each signed-in route's loading.tsx renders this, so Next prefetches it with the link and a tap gets feedback
// in one frame instead of a blank wait. The page's own title, then shapes: no numbers until the data arrives.
// Dec 24: the title was a grey bar too, so a tap on All bets showed nothing with a name for most of a second on a slow phone.
export function PageSkeleton({ rows = 4, title }: { rows?: number; title?: string }) {
  return (
    <div data-skeleton role="status" aria-live="polite" className="mx-auto min-h-[100svh] w-full max-w-5xl space-y-4">
      <span className="sr-only">Loading</span>
      {title
        ? <p data-testid="skeleton-title" className="text-[28px] font-bold leading-[1.1] tracking-[-0.02em] md:text-[34px]">{title}</p>
        : <div aria-hidden="true" className="h-8 w-56 animate-pulse rounded-input bg-muted-bg" />}
      <div aria-hidden="true" className="h-10 w-full animate-pulse rounded-input bg-muted-bg" />
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} aria-hidden="true" className="h-28 w-full animate-pulse rounded-xl bg-muted-bg" />
      ))}
    </div>
  );
}

// What a member sees between tapping a legal page or Contact and its words arriving (Jan 1). The signed-in pages' shared loading screen is a
// list of wide cards, which then collapsed into a narrow column of text. This is that column: the page's own title, then lines.
export function LegalSkeleton({ title }: { title: string }) {
  return (
    <div data-skeleton role="status" aria-live="polite" className="mx-auto flex min-h-[100svh] w-full max-w-[600px] flex-col gap-4">
      <span className="sr-only">Loading</span>
      <p data-testid="skeleton-title" className="text-[32px] font-bold leading-[1.05] tracking-[-0.02em] md:text-[40px]">{title}</p>
      {[92, 100, 84, 96, 70, 100, 88].map((w, i) => (
        <div key={i} aria-hidden="true" style={{ width: `${w}%` }} className="h-4 animate-pulse rounded-input bg-muted-bg" />
      ))}
    </div>
  );
}

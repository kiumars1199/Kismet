// The sign-in ended (signed out from another device, or it ran out) with Kismet still open: the lists and an open bet said "Check your connection and
// try again", which could never help (Dec 25). Log in comes back to the same place.
/** A failed read whose answer was "sign in first" (lib/api-core.ts writes the status last). */
export const isSignedOut = (error?: string | null) => /HTTP 401$/.test(error ?? "");

export function SignedOutNote() {
  const here = typeof location === "undefined" ? "/" : location.pathname + location.search;
  return (
    <div role="alert" data-testid="signed-out" className="flex flex-col items-start gap-3">
      <p className="font-semibold">You&apos;re signed out.</p>
      <p className="text-sm text-muted">Log in to pick up where you left off.</p>
      {/* a full load, not a Link: the page on screen was made for someone signed in */}
      <a href={`/login?next=${encodeURIComponent(here)}`} className="flex min-h-11 items-center rounded-input bg-accent px-4 font-semibold text-on-accent hover:bg-accent-hover">Log in</a>
    </div>
  );
}

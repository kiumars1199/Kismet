// fetch for a button someone waits on: it ends. A phone's connection can stall for good, and "Looking it up…" or a switched-off button then
// stayed for ever (Dec 24). After WAIT_MS it fails as "no connection" does (a TypeError), so each place says what it already says for that.
// Where the request may have gone through all the same (a pause, deleting an account) the caller says it did not hear back, never "couldn't". Lists and bets: lib/api-core.ts.
export const WAIT_MS = 25_000;

export function fetchEnds(url: string, init?: RequestInit, ms = WAIT_MS): Promise<Response> {
  const mine = new AbortController();
  const outer = init?.signal;
  if (outer?.aborted) mine.abort(outer.reason);
  outer?.addEventListener("abort", () => mine.abort(outer.reason), { once: true });
  // left running once the answer starts, so an answer that stalls halfway ends too; stopping one that was read does nothing
  setTimeout(() => mine.abort(new TypeError("no answer")), ms);
  return fetch(url, { ...init, signal: mine.signal });
}

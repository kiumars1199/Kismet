// The words a search looks through, made row by row the first time a search reads the row. They were made for all 164,000 Kalshi bets as the list
// loaded, 0.6 s with everything else on the server held up, though few visitors search All bets (Dec 26).
const SLICE = 4000;
/** `of(row)` for each row, kept once made. `ready` makes the rest, in slices with a pause between them so other requests run. */
export function whenAsked<R, T>(rows: readonly R[], of: (row: R) => T): { at: (i: number) => T; ready: () => Promise<void> } {
  const made = new Array<T | undefined>(rows.length);
  const at = (i: number): T => (made[i] ??= of(rows[i]!));
  return {
    at,
    async ready() {
      for (let i = 0; i < rows.length; i++) {
        at(i);
        if (i % SLICE === SLICE - 1) await new Promise<void>((resolve) => setImmediate(resolve));
      }
    },
  };
}

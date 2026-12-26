// Free's one check a day is counted per UTC day (lib/check/limit.ts). The limit card said "you've used it" and not when the next one
// comes (Dec 24). Hours, rounded up, so the card never promises a check sooner than it arrives.
const HOUR = 3_600_000;

/** Hours from `nowMs` until the next UTC midnight, rounded up: 1 to 24. */
export function hoursToNextCheck(nowMs: number): number {
  const d = new Date(nowMs);
  const next = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1);
  return Math.max(1, Math.ceil((next - nowMs) / HOUR));
}

export function nextCheckText(nowMs: number): string {
  const h = hoursToNextCheck(nowMs);
  return h <= 1 ? "Your next free check opens within the hour." : `Your next free check opens in about ${h} hours.`;
}

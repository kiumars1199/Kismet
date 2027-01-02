// How long this server took to get its bets the first time, step by step. A visitor who lands on a server just after an update waits for it
// (3 to 4 s on Dec 26), and nothing said whether that was the download, the unpacking or the start itself. Durations only.
const MAX = 24;
const g = globalThis as unknown as { __meFirstLoad?: Map<string, [from: number, to: number]> };
const steps = (g.__meFirstLoad ??= new Map());

/** Keeps when a step ran (ms since the server started), the first time each one does. */
export function step(name: string, from: number, to = performance.now()): void {
  if (steps.size < MAX && !steps.has(name)) steps.set(name, [from, to]);
}

/** The Server-Timing header: every step's duration, and when it began after the server's start. */
export const firstLoadHeader = (): string =>
  [...steps].map(([name, [from, to]]) => `${name.replace(/[^\w-]/g, "_")};dur=${Math.round(to - from)};desc="at ${Math.round(from)}"`).join(", ");

/** Tests. */
export const _forgetSteps = () => steps.clear();

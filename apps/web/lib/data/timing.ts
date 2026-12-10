// Marc, Dec 10: "I press a filter and it takes 20-30 sec". The list routes time each step of a request and, for an admin only,
// send it back (Server-Timing + X-Kismet-Instance), so the admin line on Today (components/screener/AdminTiming.tsx) says
// where the time went: sign-in, limits, data load, Kalshi build, Kalshi prices, the list itself, and whether the server was fresh.
// Server only. Nothing here changes what a request does.

const bootAt = Date.now();
let served = 0;

export class StepTimer {
  private last = performance.now();
  readonly steps: [string, number][] = [];
  /** Records the time since the previous mark (or the timer's start) under `name`; a repeated name adds up. */
  mark(name: string): void {
    const now = performance.now();
    const ms = now - this.last;
    this.last = now;
    const hit = this.steps.find(([n]) => n === name);
    if (hit) hit[1] += ms;
    else this.steps.push([name, ms]);
  }
  /** The Server-Timing header value: `auth;dur=12.3, data;dur=840.0`. */
  header(): string {
    return this.steps.map(([n, ms]) => `${n};dur=${ms.toFixed(1)}`).join(", ");
  }
}

/** This server's age, how many list requests it has answered, and its memory: a cold start reads `age=2s; n=1`. */
export function instanceLine(): string {
  served += 1;
  const m = process.memoryUsage();
  return `age=${Math.round((Date.now() - bootAt) / 1000)}s; n=${served}; rss=${Math.round(m.rss / 1e6)}MB; heap=${Math.round(m.heapUsed / 1e6)}MB`;
}

// One bet's price history, for the small line at the top of its page and the chart further down: asked for once, not by each (Dec 25).
import { fetchTwice } from "@/lib/ask";
import type { HistoryPoint } from "./points";

export type History = { points: HistoryPoint[]; interval_s: number | null; venue: string; source?: "file" | "live" | null; as_of?: number | null };

export const KEEP_MS = 60_000;
const kept = new Map<string, { at: number; answer: Promise<History> }>();

export function loadHistory(id: string): Promise<History> {
  const hit = kept.get(id);
  if (hit && Date.now() - hit.at < KEEP_MS) return hit.answer;
  if (kept.size > 30) kept.clear();
  const answer = fetchTwice(`/api/markets/${encodeURIComponent(id)}/history`).then((r) => (r.ok ? (r.json() as Promise<History>) : Promise.reject(new Error(String(r.status)))));
  kept.set(id, { at: Date.now(), answer });
  answer.catch(() => { if (kept.get(id)?.answer === answer) kept.delete(id); });   // a failure is not kept: Try again asks again
  return answer;
}

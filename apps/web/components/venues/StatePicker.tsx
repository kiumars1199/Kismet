"use client";
// F9: where the visitor picks their state (saved in a cookie). /settings#state, and /state for anyone (no account).
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { card } from "@/components/kit";
import { US_STATES } from "@/lib/venues/states";
import { STATE_PROMISE } from "@/lib/venues/availability-text";
import { useAvailability } from "./VenueAvailability";
import { fetchEnds } from "@/lib/fetchEnds";

/** `next`: a same-site path (already checked by safeNext) to go back to after saving, e.g. from /state. */
export function StatePicker({ next = null, as: Heading = "h2" }: { next?: string | null; as?: "h1" | "h2" } = {}) {
  const router = useRouter();
  const { state } = useAvailability();
  const [error, setError] = useState("");
  // What the person just chose, and how its save is going (Dec 28). The box showed the saved state only, so on a slow connection a
  // pick snapped back to the old value until the server had answered, and on this page by itself a save that worked said nothing
  // at all. Now the box keeps the pick, and the line beside "State" says Saving… and then Saved. A save that fails puts the old
  // value back, under the message.
  const [chosen, setChosen] = useState<string | null>(null);
  const [saving, setSaving] = useState<"" | "busy" | "done">("");
  const asked = useRef(0);
  async function pick(value: string) {
    const mine = ++asked.current;
    setError(""); setChosen(value); setSaving("busy");
    const res = await fetchEnds("/api/state", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ state: value || null }) }).catch(() => null);
    if (mine !== asked.current) return;   // a newer pick is on its way: its answer decides what is shown
    if (res?.ok) {
      if (next) return window.location.assign(next);   // "Saving…" stays up until the page it came from is back
      setSaving("done"); router.refresh();
    } else { setChosen(null); setSaving(""); setError("Couldn't save your state. Try again."); }
  }
  return (
    <section id="state" aria-labelledby="state-h" data-testid="state-picker" className={`${card} flex flex-col gap-3 p-5 md:p-6`}>
      <Heading id="state-h" className="text-lg font-semibold">Your state</Heading>
      <p className="text-sm text-soft">Pick the US state you bet from. Saved in this browser.</p>
      <label className="flex flex-col gap-1 text-sm">
        <span className="flex items-baseline justify-between gap-3 max-w-xs">
          <span className="text-muted">State</span>
          <span role="status" data-testid="state-saved" className="text-[13px] text-faint">{saving === "busy" ? "Saving…" : saving === "done" ? "Saved" : ""}</span>
        </span>
        <select value={chosen ?? state ?? ""} onChange={(e) => void pick(e.target.value)} data-testid="state-select"
          className="min-h-11 w-full max-w-xs rounded-input border border-border bg-surface px-3 text-base text-text md:text-sm">
          <option value="">Not set</option>
          {Object.entries(US_STATES).map(([code, name]) => <option key={code} value={code}>{name}</option>)}
        </select>
      </label>
      {/* under the box, not above it: while the page's font is still arriving a sentence this long can wrap onto one line more or
          fewer, and above the box that moved the box (the footer-in-pieces test caught it). Here it moves nothing one can tap. */}
      <p data-testid="state-promise" className="text-[13px] leading-5 text-muted">{STATE_PROMISE}</p>
      {error && <p role="alert" className="text-sm text-warning">{error}</p>}
    </section>
  );
}

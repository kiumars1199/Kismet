"use client";
// All bets with "Kalshi" picked: save what is on the list, and open the saved views (Dec 27: with Kalshi picked neither could be reached, though
// the list has its own filters). The quick chips stay away: some of them are filters Kalshi's bets can't be checked against.
import { useState } from "react";
import { KALSHI_KEYS } from "@/lib/filters/kalshiList";
import type { FilterState } from "@/lib/filters/state";
import { parse, serialize } from "@/lib/filters/url";
import { saveError, savePresetFromState } from "@/lib/presets";
import { suggestViewName } from "@/lib/presets-name";
import { SavedViews } from "./SavedViews";
import { SaveViewDialog } from "./SaveViewDialog";

/** A view as this list shows it: a filter it leaves out (still in the link for the other lists) would quietly narrow an alert made from the view. */
export function kalshiViewState(state: FilterState): FilterState {
  const all = serialize({ ...state, page: 1 }), kept = new URLSearchParams();
  for (const k of KALSHI_KEYS) { const v = all.get(k); if (v !== null) kept.set(k, v); }
  return parse(kept);
}

/** `canSave`: a search or a filter is on, so there is something to save. */
export function KalshiViewLinks({ state, canSave, onChange }: { state: FilterState; canSave: boolean; onChange: (patch: Partial<FilterState>) => void }) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const link = "min-h-11 text-[13px] font-medium text-accent-hover";
  async function save(name: string, emoji: string | null) {
    try {
      await savePresetFromState(kalshiViewState(state), name, emoji);
      setSaving(false); setError(null); setNote(`Saved “${name}”`); setTimeout(() => setNote(null), 2500);
    } catch (e) {
      setError(saveError(e));
    }
  }
  return (
    <div className="-my-2 flex min-h-11 flex-wrap items-center gap-x-5">
      <SavedViews onApply={onChange} className={link} />
      {canSave && <button type="button" onClick={() => setSaving(true)} className={link}>+ Save this view</button>}
      <span role="status" className="text-[13px] text-accent-softer empty:hidden">{note}</span>
      <SaveViewDialog open={saving} title="Save this view" name={suggestViewName(kalshiViewState(state))} error={error} onSubmit={save} onClose={() => { setSaving(false); setError(null); }} />
    </div>
  );
}

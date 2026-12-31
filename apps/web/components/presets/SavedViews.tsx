"use client";
// #19 (Marc, Nov 20): "Saved views" opens the list of the user's saved views (apply, rename, delete) on Best bets and
// All markets. The list itself loads just after the button shows, so the first tap opens it at once.
import dynamic from "next/dynamic";
import { useState } from "react";
import type { FilterState } from "@/lib/filters/state";
import { warmed } from "@/lib/warmed";

const [SavedViewsDialog, useDialogWarm] = warmed(dynamic(() => import("./SavedViewsDialog"), { ssr: false }), () => import("./SavedViewsDialog").then((m) => m.default));

export function SavedViews({ onApply, className }: { onApply: (patch: Partial<FilterState>) => void; className: string }) {
  const [open, setOpen] = useState(false);
  useDialogWarm(600);   // in Today's Filters the button is there for a second or two before it is tapped
  return (
    <>
      <button type="button" aria-haspopup="dialog" data-testid="saved-views" onClick={() => setOpen(true)} className={className}>Saved views</button>
      {open && <SavedViewsDialog onApply={onApply} onClose={() => setOpen(false)} />}
    </>
  );
}

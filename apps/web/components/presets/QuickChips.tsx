"use client";
// Quick filter chips (docs/04 § Quick filter chips): the user's favorite topics pinned first, then the standard
// chips, then "+ Save this view". Each chip toggles a FilterState patch. Screener pages render <QuickChips state onChange />.
import { useEffect, useRef, useState } from "react";
import { withinHours } from "@/lib/filters/closes";
import type { FilterState } from "@/lib/filters/state";
import { PresetQuotaError, savePresetFromState } from "@/lib/presets";
import { useProfile } from "@/lib/repo/hooks";
import { TAXONOMY } from "@/lib/taxonomy";
import { suggestViewName } from "@/lib/presets-name";
import { chipClass, SaveViewDialog } from "./SaveViewDialog";
import { SavedViews } from "./SavedViews";

type Patch = Partial<FilterState>;
interface Chip { key: string; label: string; on: (s: FilterState) => boolean; toggle: (s: FilterState) => Patch }

const toggleIn = <T,>(list: T[] | undefined, v: T): T[] | undefined => {
  const next = list?.includes(v) ? list.filter((x) => x !== v) : [...(list ?? []), v];
  return next.length ? next : undefined;
};
const flag = (key: string, label: string, field: keyof FilterState, value: unknown): Chip => ({
  key, label, on: (s) => s[field] === value, toggle: (s) => ({ [field]: s[field] === value ? undefined : value }),
});
const topicChip = (id: string, label?: string): Chip => ({
  key: `t:${id}`, label: label ?? TAXONOMY[id]?.label ?? id,
  on: (s) => !!s.topics?.includes(id), toggle: (s) => ({ topics: toggleIn(s.topics, id) }),
});

const STANDARD: Chip[] = [
  // Dec 24: plain questions that find bets. "Ranked bets only", "Confident" and "Validated" stood here (the old model's checks,
  // which pass nothing today) and "Live" (games in progress, which every scan leaves out): each one emptied the page.
  flag("x2", "Pays 2x or more", "pays_min", 2),
  { key: "cw", label: "Closes in 24 hours", on: (s) => s.closes_within_h === 24, toggle: (s) => withinHours(s.closes_within_h === 24 ? undefined : 24) },
  topicChip("weather", "Weather"), topicChip("sports.nfl"), topicChip("sports.soccer"),
  { key: "c:crypto", label: "Crypto", on: (s) => !!s.categories?.includes("crypto"), toggle: (s) => ({ categories: toggleIn(s.categories, "crypto") }) },
  { key: "xc:sports", label: "Hide sports", on: (s) => !!s.exclude_categories?.includes("sports"), toggle: (s) => ({ exclude_categories: toggleIn(s.exclude_categories, "sports") }) },
];

export function QuickChips({ state, onChange }: { state: FilterState; onChange: (patch: Patch) => void }) {
  const { favorite_topics } = useProfile();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  // Desktop: the row is one scrolling line; "+ Save this view" and "Saved views" stay pinned at its right end, and a fade says there is more.
  const row = useRef<HTMLDivElement>(null);
  const pinned = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState(false);
  const nChips = favorite_topics.length;
  useEffect(() => {
    const el = row.current;
    if (!el) return;
    // more = chips are hidden under the pinned ones: the row is not scrolled to its end. The pinned width is the scroll padding, so Tab
    // (or any focus) scrolls a chip fully clear of them.
    const measure = () => {
      const desktop = window.matchMedia("(min-width: 768px)").matches;
      el.style.scrollPaddingInlineStart = "12px";
      el.style.scrollPaddingInlineEnd = desktop && pinned.current ? `${pinned.current.offsetWidth + 12}px` : "12px";
      setMore(desktop && el.scrollLeft + el.clientWidth < el.scrollWidth - 1);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    el.addEventListener("scroll", measure, { passive: true });
    return () => { ro.disconnect(); el.removeEventListener("scroll", measure); };
  }, [nChips]);
  const favs = favorite_topics.filter((id) => TAXONOMY[id]).map((id) => topicChip(id));
  const chips = [...favs, ...STANDARD.filter((c) => !favs.some((f) => f.key === c.key))];

  async function save(name: string, emoji: string | null) {
    try {
      await savePresetFromState(state, name, emoji);
      setSaving(false); setError(null); setNote(`Saved “${name}”`); setTimeout(() => setNote(null), 2500);
    } catch (e) {
      setError(e instanceof PresetQuotaError ? `You can keep ${e.limit} saved ${e.limit === 1 ? "view" : "views"} on your plan. Delete one or upgrade.` : "Couldn’t save. Try again.");
    }
  }

  return (
    // One line at every width (T-wt2i): the server renders this row before the profile lands (no favorite chips), and the browser adds them
    // ~450 ms later. With wrapping, 3 saved topics at 1440 pushed the row's last chip (or an empty item) onto a second line and moved the
    // page 8 px (52 px when a wider set wraps). A single scrolling line has the same height with or without them.
    <div ref={row} role="group" aria-label="Quick filters"
      // Chrome does not scroll a chip that is only partly visible into view on focus (Tab to the end and Shift+Tab back left "College basketball"
      // 0 of 161 px visible at 1100). The scroll padding above keeps a focused chip clear of the pinned chips and the row's edges.
      onFocus={(e) => (e.target as HTMLElement).scrollIntoView?.({ inline: "nearest", block: "nearest" })} className="-mx-4 flex items-center gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:px-0">
      {chips.map((c, i) => {
        const on = c.on(state);
        return (
          <button key={c.key} type="button" aria-pressed={on} onClick={() => onChange({ ...c.toggle(state), page: 1 })}
            className={`${chipClass(on)} flex-none`}>
            {i < favs.length && (
              <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-label="Favorite topic" className="text-accent">
                <path d="M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3l-5.9 3.3 1.3-6.6-4.9-4.6 6.6-.8z" />
              </svg>
            )}
            {c.label}
          </button>
        );
      })}
      <div ref={pinned} className="flex flex-none items-center gap-2 md:sticky md:right-0 md:bg-background md:pl-1">
        {more && <span aria-hidden="true" data-testid="chips-fade" className="pointer-events-none absolute inset-y-0 -left-8 hidden w-8 bg-gradient-to-r from-transparent to-background md:block" />}
        <button type="button" onClick={() => setSaving(true)} className={`${chipClass(false)} flex-none`}>+ Save this view</button>
        <SavedViews onApply={onChange} className={`${chipClass(false)} flex-none`} />
        {/* empty:hidden: an empty flex item still takes a gap-2 slot, and when the chips fill the row (3 saved topics at 1440) that slot wrapped to a second line and moved the page 8 px once the profile loaded */}
        <span role="status" className="flex-none text-[13px] text-accent-softer empty:hidden">{note}</span>
      </div>
      <SaveViewDialog open={saving} title="Save this view" name={suggestViewName(state)} error={error} onSubmit={save} onClose={() => { setSaving(false); setError(null); }} />
    </div>
  );
}

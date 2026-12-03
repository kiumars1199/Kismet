// UI v2 Combos tabs (docs/design/ui-v2 A-Combos, plus 5–10x): each `pays` floor (the ?pays= value) holds the combos up to the next floor.
import type { ComboPays } from "@/lib/combos";

export const COMBO_TABS: { pays: ComboPays; label: string; max: number }[] = [
  { pays: 2, label: "~2x", max: 3 }, { pays: 3, label: "3–5x", max: 5 }, { pays: 5, label: "5–10x", max: 10 }, { pays: 10, label: "10x+", max: Infinity },
];

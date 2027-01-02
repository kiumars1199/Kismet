import { CheckCircle, ComboIcon, Star, Ticket } from "@/components/kit/icons";
import type { TabIcon } from "./nav";

const GLYPH = { star: Star, combo: ComboIcon, check: CheckCircle, ticket: Ticket } as const;

/** A tab's icon (docs/design/ui-v2: 22 px, 1.8 stroke, currentColor). */
export function TabGlyph({ icon, size = 22 }: { icon: TabIcon; size?: number }) {
  const G = GLYPH[icon];
  return <G size={size} strokeWidth={1.8} />;
}

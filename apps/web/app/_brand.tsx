// Brand pieces for the share cards (opengraph-image routes): the mark, the wordmark, and the two site fonts
// as static TTF instances (Space Grotesk Bold, Inter Regular; Latin subset, cut from the next/font files).
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { STAR } from "@/components/shell/brand";

export const TAGLINE = "Good-value bets on Polymarket.";
export const C = { bg: "#0A0D12", surface: "#121821", border: "#212A36", text: "#F2F6FA", muted: "#A0AAB8", accent: "#8CCBFF", onAccent: "#06121D", soft: "#D6EDFF" };   // UI v2 "Ice" (docs/design/ui-v2)

// withDefault: keep next/og's own Noto Sans first (the default face), for cards whose body text predates the brand fonts.
// Read once per server process and reused: every share image used to re-read ~0.5 MB of font files, and the dev server
// kept each copy alive. A failed read is not cached.
const fontCache = new Map<boolean, ReturnType<typeof loadFonts>>();
export function brandFonts({ withDefault = false } = {}) {
  let p = fontCache.get(withDefault);
  if (!p) {
    p = loadFonts(withDefault);
    fontCache.set(withDefault, p);
    p.catch(() => fontCache.delete(withDefault));
  }
  return p;
}

async function loadFonts(withDefault: boolean) {
  const [grotesk, inter, noto] = await Promise.all([
    readFile(join(process.cwd(), "app/SpaceGrotesk-Bold.ttf")),
    readFile(join(process.cwd(), "app/Inter-Regular.ttf")),
    withDefault ? readFile(join(process.cwd(), "node_modules/next/dist/compiled/@vercel/og/noto-sans-v27-latin-regular.ttf")) : null,
  ]);
  return [
    ...(noto ? [{ name: "Noto Sans", data: noto, weight: 400 as const, style: "normal" as const }] : []),
    { name: "Space Grotesk", data: grotesk, weight: 700 as const, style: "normal" as const },
    { name: "Inter", data: inter, weight: 400 as const, style: "normal" as const },
  ];
}

// Mark + wordmark, same geometry as app/icon.svg and the header Logo.
export function Wordmark({ size = 44 }: { size?: number }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: size * 0.36, fontFamily: "Space Grotesk", fontWeight: 700, fontSize: size, letterSpacing: "-0.01em", color: C.text }}>
      <svg width={size * 1.3} height={size * 1.3} viewBox="0 0 32 32">
        <rect width="32" height="32" rx="10" fill={C.accent} />
        <path fill={C.onAccent} transform="translate(6.75 6.75) scale(0.77)" d={STAR} />
      </svg>
      Kismet
    </div>
  );
}

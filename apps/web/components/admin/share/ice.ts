// T-adm1: the UI v2 "Ice" tokens (docs/design/ui-v2/README.md), scoped to /admin/share and /admin/share/qr only.
// Plain Tailwind arbitrary values so nothing global (globals.css, the layout, the nav) changes; the UI lane owns those.
export const ICE = {
  bg: "#0A0D12", surface: "#121821", surface2: "#18202B", border: "#212A36", text: "#F2F6FA", muted: "#A0AAB8",
  faint: "#8A95A5", accent: "#8CCBFF", onAccent: "#06121D",
} as const;

/** Headings and big numbers: Inter Tight (loaded by the share layout as --font-inter-tight), else Inter. */
export const tight = "[font-family:var(--font-inter-tight),var(--font-inter),ui-sans-serif,system-ui,sans-serif]";
export const card = "rounded-[18px] border border-[#212A36] bg-[#121821]";
export const btnAccent = "inline-flex min-h-12 items-center justify-center gap-2 rounded-[14px] bg-[#8CCBFF] px-4 text-[15px] font-bold text-[#06121D] transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#8CCBFF] disabled:opacity-60";
export const btnLine = "inline-flex min-h-12 items-center justify-center gap-2 rounded-[14px] border border-[#212A36] bg-transparent px-4 text-[15px] font-bold text-[#F2F6FA] transition-colors hover:bg-[#18202B] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#8CCBFF] disabled:opacity-60";
export const field = "min-h-11 w-full rounded-[14px] border border-[#212A36] bg-[#0A0D12] px-3 text-[15px] text-[#F2F6FA] placeholder:text-[#8A95A5] focus:border-[#8CCBFF] focus:outline-none";
export const label = "text-[12px] font-bold uppercase tracking-[0.08em] text-[#8A95A5]";

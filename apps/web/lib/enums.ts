// The word lists the browser needs for its filters. Apart from lib/schemas.ts (the checks on the engine's files), which only the server loads.
import "@/lib/zod-jitless";
import * as z from "zod/mini";

export const Category = z.enum(["sports", "crypto", "politics", "finance", "culture", "weather", "tech", "geopolitics", "other"]);
export const MarketType = z.enum(["moneyline", "spreads", "totals", "props", "yes/no", "multi-outcome"]);
export const Verdict = z.enum(["worth it", "thin", "not worth it", "no sellers", "no book"]);

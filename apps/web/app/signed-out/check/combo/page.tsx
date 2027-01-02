// The plain /check/combo a signed-out visitor opens (no ?m=, no ?legs=): the same for everyone, so it is ready-made and served from the edge.
// middleware.ts rewrites to here (lib/static-routes.ts routeFor); a direct request is a 404. Any other /check/combo renders per request.
import ComboPage from "../../../check/combo/page";
import { PARLAY_METADATA } from "@/lib/check/parlayPreview";

export const metadata = { ...PARLAY_METADATA, alternates: { canonical: "/check/combo" } };
export const dynamic = "force-static";
export const revalidate = 300;

export default function Page() {
  return <ComboPage searchParams={Promise.resolve({})} />;
}

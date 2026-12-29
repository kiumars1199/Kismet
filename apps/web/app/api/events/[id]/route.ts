import { apiRowBudget, eventBody, listedIn, notFound, withTier } from "@/lib/data/respond";
import { parse } from "@/lib/filters/url";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return withTier(req, "markets", async (store, tier, me) => {
    const markets = store.byEvent.get(id);
    const body = markets && eventBody(store, markets, tier);
    if (!body) return notFound("Event");
    const query = new URL(req.url).searchParams;
    const listed = query.has("list") ? { listed: listedIn(store, body, parse(query)) } : {};
    return (await apiRowBudget(req, tier, me, body.markets.map((m) => m.id))) ?? Response.json({ ...body, ...listed });
  });
}

// /api/admin/campaigns (T-adm1): the campaign links on /admin/share. GET lists them with their counts; POST creates
// or archives one. Same order as /api/admin: requireAdmin (404 for anyone else; the middleware already 404s /api/admin*
// for non-admins) → same-origin (CSRF) → rate limit → strict zod → audit intent row → act with the service role →
// ".done" row. If the audit row can't be written, nothing changes (500).
import { z } from "zod";
import { rateLimit } from "@/lib/abuse";
import { adminOnly405, audit, requireAdmin, type AdminCtx } from "@/lib/admin/server";
import { sameOrigin } from "@/lib/auth/server";
import { CampaignInput, dayStart } from "@/lib/campaigns/core";
import { archiveLink, createLink, listLinks } from "@/lib/campaigns/server";
import { readBody } from "@/lib/repo/server";
import { requestZone } from "@/lib/zone-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const other = adminOnly405("GET, POST");
export const PUT = other, PATCH = other, DELETE = other, OPTIONS = other;

const Body = z.discriminatedUnion("action", [
  z.object({ ...CampaignInput.shape, action: z.literal("create") }).strict(),
  z.object({ action: z.literal("archive"), id: z.uuid() }).strict(),
]);

const fail = (status: number, error: string) => Response.json({ error }, { status, headers: { "Cache-Control": "private, no-store" } });

export async function GET(): Promise<Response> {
  const { db } = await requireAdmin();
  try {
    const links = await listLinks(db, dayStart(Date.now(), await requestZone()));
    return Response.json({ links }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (e) {
    console.error("[admin campaigns] list:", (e as Error).message);
    return fail(503, "Campaign links aren't set up yet. Apply supabase/migrations/20261201000000_campaign_links.sql.");
  }
}

export async function POST(req: Request): Promise<Response> {
  const ctx = await requireAdmin();
  if (!sameOrigin(req)) return fail(403, "Bad origin");
  const limited = await rateLimit("admin", `u:${ctx.admin.id}`);
  if (limited) return limited;
  const parsed = Body.safeParse(await readBody(req).catch(() => null));
  if (!parsed.success) return fail(400, parsed.error.issues[0]?.message ?? "Invalid request");
  try {
    return await act(ctx, parsed.data);
  } catch (e) {
    console.error("[admin campaigns]", parsed.data.action, (e as Error).message);
    return fail(500, "That didn't work. Check the audit log before retrying.");
  }
}

async function done(ctx: AdminCtx, action: string, target: string, after: unknown) {
  await audit(ctx, `${action}.done`, target, null, after).catch((e) => console.error("[admin campaigns] done row:", (e as Error).message));
}

async function act(ctx: AdminCtx, b: z.infer<typeof Body>): Promise<Response> {
  if (b.action === "create") {
    await audit(ctx, "campaign.create", b.slug, null, { name: b.name, slug: b.slug });
    const r = await createLink(ctx.db, { name: b.name, slug: b.slug, by: ctx.admin.id });
    if (!r.ok) return fail(409, `/j/${b.slug} is already used by another link (archived links keep theirs). Pick another.`);
    await done(ctx, "campaign.create", b.slug, { id: r.link.id });
    return Response.json({ ok: true, link: r.link });
  }
  await audit(ctx, "campaign.archive", b.id);
  const link = await archiveLink(ctx.db, b.id);
  if (!link) return fail(404, "No live link with that id");
  await done(ctx, "campaign.archive", b.id, { slug: link.slug });
  return Response.json({ ok: true });
}

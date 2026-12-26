// Data export (docs/14 §1, CCPA access right): everything we hold for the user, as JSON.
import { readAll, withUser } from "@/lib/repo/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = (req: Request) =>
  withUser(req, async (ctx) => {
    const { data: user } = await ctx.db.auth.getUser();
    const { data: profile, error: noProfile } = await ctx.db.from("profiles").select("*").maybeSingle();
    const { data: subscription, error: noPlan } = await ctx.db.from("subscriptions")
      .select("tier, status, current_period_end, cancel_at_period_end, trialed_at").maybeSingle();
    // "Everything we hold", or no file: a plan that could not be read was written as `"subscription": null`, which says a paying customer
    // has no plan on record (Dec 26). The lists below already refuse a failed read the same way (readAll).
    // the same for the account itself: asked a second time here (the guard asked first), and no answer left the email and the sign-up date out
    if (noProfile || noPlan || !user.user) {
      console.error("[export] read failed:", (noProfile ?? noPlan)?.message ?? "the account was not read");
      return Response.json({ error: "Couldn't prepare your export. Try again." }, { status: 503, headers: { "Cache-Control": "no-store" } });
    }
    const body = {
      exported_at: new Date().toISOString(),
      account: { id: ctx.userId, email: user.user?.email, created_at: user.user?.created_at, accepted_terms_at: profile?.accepted_terms_at },
      subscription,
      ...(await readAll(ctx, { allAlerts: true })),
    };
    return new Response(JSON.stringify(body, null, 2), {
      headers: {
        "Content-Type": "application/json",
        "Content-Disposition": `attachment; filename="kismet-export-${body.exported_at.slice(0, 10)}.json"`,
        "Cache-Control": "no-store",
      },
    });
  });

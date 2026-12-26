// Delete account (docs/14 §1): confirm by typing the email → cancel Stripe subscription → delete the
// Supabase user (every row cascades) → sign out. Stripe first: a failed cancel must not leave a paying ghost.
import { cookies } from "next/headers";
import { z } from "zod";
import { deleteAccount } from "@/lib/auth/delete";
import { DELETED_COOKIE } from "@/lib/auth/ended-cookie";
import { COOKIE_OPTIONS } from "@/lib/auth/server";
import { readBody, withUser } from "@/lib/repo/server";
import { TOO_LARGE, tooLarge } from "@/lib/body";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.object({ email: z.string().max(254) }).strict();

export const DELETE = (req: Request) =>
  withUser(req, async ({ db, userId, email = "" }) => {
    const raw = await readBody(req);
    if (raw === TOO_LARGE) return tooLarge();
    const parsed = Body.safeParse(raw);
    // the email the guard just verified: asking the account service again could fail, and then the right email was "not exact" (Dec 26)
    if (!parsed.success || parsed.data.email.trim().toLowerCase() !== email.toLowerCase()) {
      return Response.json({ error: "Type your account email exactly to confirm." }, { status: 400 });
    }
    const r = await deleteAccount(userId);
    if (!r.ok) return Response.json({ error: r.error }, { status: r.status });
    await db.auth.signOut({ scope: "local" }).catch(() => {});
    (await cookies()).set(DELETED_COOKIE, "1", { ...COOKIE_OPTIONS, maxAge: 86_400 });   // middleware.ts: Sign up next, not "You were signed out"
    return Response.json({ deleted: true });
  });

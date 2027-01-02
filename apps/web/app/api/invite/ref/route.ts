// F13: a shared bet link (/m/<id>?ref=<code>) carries the sharer's invite code. The page posts it here and the code is
// remembered for 30 days exactly like /invite/<code> does (HttpOnly cookie, read once at first sign-in). Public: the
// visitor is signed out. A bad code is ignored. Never an error the visitor sees.
import { NextResponse } from "next/server";
import { COOKIE_OPTIONS, sameOrigin } from "@/lib/auth/server";
import { readInviteCode } from "@/lib/invites/core";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!sameOrigin(req)) return new Response(null, { status: 204 });
  const body = (await req.json().catch(() => null)) as { code?: unknown } | null;
  const res = new NextResponse(null, { status: 204, headers: { "Cache-Control": "no-store" } });
  const code = typeof body?.code === "string" ? readInviteCode(body.code) : null;   // as /invite/<code> reads it
  if (code) res.cookies.set("me_invite", code, { ...COOKIE_OPTIONS, maxAge: 30 * 86_400 });
  return res;
}

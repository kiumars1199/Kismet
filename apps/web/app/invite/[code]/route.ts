// F13: an invite link. Remembers the code for 30 days in an HttpOnly cookie and sends the visitor to sign up. A bad
// code is ignored (plain /signup). The cookie is read once, at first sign-in (lib/invites/signin.ts).
import { NextResponse } from "next/server";
import { COOKIE_OPTIONS } from "@/lib/auth/server";
import { readInviteCode } from "@/lib/invites/core";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ code: string }> }) {
  const code = readInviteCode((await params).code);   // also in capitals, or with a sentence's full stop still on it
  // ?invited=1: the sign-up page says a friend invited them and what Kismet is (Dec 24: an invited friend landed on a bare form). Only words:
  // the credit still comes from the cookie alone.
  const res = NextResponse.redirect(new URL(code ? "/signup?invited=1" : "/signup", req.url), 307);
  if (code) {
    res.cookies.set("me_invite", code, { ...COOKIE_OPTIONS, maxAge: 30 * 86_400 });
  }
  res.headers.set("Cache-Control", "no-store");
  return res;
}

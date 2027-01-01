// Continue with Google (docs/08). Form POST from /login (box ticked) → Google consent → /auth/callback.
import { NextResponse } from "next/server";
import { clientKey, rateLimit } from "@/lib/abuse";
import { authEnabled, safeNext, sameOrigin, supabaseServer } from "@/lib/auth/server";
import { rememberTerms } from "@/lib/auth/terms";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const origin = new URL(req.url).origin;
  // Every way back to Log in keeps the page they were headed for (Jan 1): "too many tries" and "Google didn't start" dropped it, so
  // the sign-in that followed, by any method, ended on Today.
  let next = "/";
  const back = (q: string) => NextResponse.redirect(`${origin}/login?${q}${next === "/" ? "" : `&next=${encodeURIComponent(next)}`}`, 303);
  if (!authEnabled() || !sameOrigin(req)) return back("error=unavailable");
  const form = await req.formData().catch(() => null);
  next = safeNext(form?.get("next")?.toString());
  if (process.env.NEXT_PUBLIC_GOOGLE_AUTH !== "1") return back("error=google");   // provider not configured yet
  // A form navigation, so BotID can't attach its header here (docs/SECURITY_EVIDENCE.md); 5/min per IP still applies.
  if (await rateLimit("auth_ip", clientKey(req))) return back("error=rate");
  if (form?.get("accept") !== "on") return back("error=terms");

  const { data, error } = await (await supabaseServer()).auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: `${origin}/auth/callback?next=${encodeURIComponent(next)}`,
      scopes: "openid email profile",
      skipBrowserRedirect: true,
    },
  });
  if (error || !data.url) return back("error=google");
  await rememberTerms();
  return NextResponse.redirect(data.url, 303);
}

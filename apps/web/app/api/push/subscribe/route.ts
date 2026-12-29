// F10: POST { endpoint, keys: { p256dh, auth } } saves this device for web push and sends it a first alert ({ ok, hello }: did the push service take it); DELETE { endpoint } turns it off;
// PUT { endpoint } answers { on }: whether this device is on this account (changes nothing; the endpoint stays out of the address, which gets logged).
// Signed in, same origin, Pro or Premium (lib/alerts-push-store.ts). Stored in push_subscriptions under RLS.
import { pushPublicKey, sendHello, type PushSub } from "@/lib/alerts-push";
import { hasSubscription, removeSubscription, saveSubscription } from "@/lib/alerts-push-store";
import { adminEnabled, authEnabled, getMe, supabaseAdmin } from "@/lib/auth/server";
import { TOO_LARGE, tooLarge } from "@/lib/body";
import { readBody, withUser } from "@/lib/repo/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// The public VAPID key the browser subscribes with (not a secret: every subscribing browser gets it). null while the server has none (lib/alerts-push.ts).
// No sign-in needed: the answer is the same for everyone, so the card skips an account lookup and the live site can be checked from outside.
export const GET = () => authEnabled()
  ? Response.json({ publicKey: pushPublicKey() }, { headers: { "Cache-Control": "no-store" } })
  : Response.json({ error: "Accounts are off" }, { status: 404 });

export const POST = (req: Request) =>
  withUser(req, async ({ db, userId }) => {
    const raw = await readBody(req);
    if (raw === TOO_LARGE) return tooLarge();
    const saved = await saveSubscription(db, userId, (await getMe()).tier, raw, adminEnabled() ? supabaseAdmin() : null);
    return saved.ok ? Response.json({ ok: true, hello: await sendHello(raw as PushSub) }) : saved;   // saved.ok = the body passed its schema
  });

export const PUT = (req: Request) =>
  withUser(req, async ({ db, userId }) => {
    const raw = await readBody(req);
    if (raw === TOO_LARGE) return tooLarge();
    return hasSubscription(db, userId, raw);
  });

export const DELETE = (req: Request) =>
  withUser(req, async ({ db, userId }) => {
    const raw = await readBody(req);
    if (raw === TOO_LARGE) return tooLarge();
    return removeSubscription(db, userId, raw);
  });

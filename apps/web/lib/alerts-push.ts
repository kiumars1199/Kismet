// F10 web push sender. Server only: imported by lib/alerts-server.ts (the cron), never by a client component, so the
// `web-push` package stays out of every browser bundle. Every push is signed with a VAPID key pair:
//   VAPID_PUBLIC_KEY (or NEXT_PUBLIC_VAPID_PUBLIC_KEY) + VAPID_PRIVATE_KEY  when both are set in Vercel, or else
//   a pair derived from UNSUBSCRIBE_SECRET (Dec 23: nobody had set the three variables, so phone alerts were off for everyone). Same way as
//   lib/share/sig.ts: an existing server secret under its own label, nothing stored, and the pair says nothing about the secret.
//   VAPID_SUBJECT  "mailto:you@example.com" or the site URL (the default)
// A phone is tied to the pair it subscribed with: changing the pair (or UNSUBSCRIBE_SECRET, while derived) means turning phone alerts on again.
// With no pair at all pushConfigured() is false and the evaluator skips push entirely.
import { createECDH, hkdfSync } from "node:crypto";
import { siteUrl } from "@/lib/email";
import { sendNotification } from "web-push";   // v4 has no default export: `webpush.sendNotification` threw on every push and read as "failed" (Dec 23)

export interface PushSub { endpoint: string; keys: { p256dh: string; auth: string } }
export interface PushPayload { title: string; body: string; url: string }
export type PushResult = "sent" | "gone" | "failed";

interface Pair { publicKey: string; privateKey: string }
let derived: (Pair & { from: string }) | undefined;

function derivedPair(secret: string): Pair {
  if (derived?.from === secret) return derived;
  for (let n = 0; ; n++) {   // a P-256 key must be below the curve's order: all but about 1 in 4 billion 32-byte values are
    const ecdh = createECDH("prime256v1");
    const key = Buffer.from(hkdfSync("sha256", secret, "", `kismet web push vapid v1 ${n}`, 32));
    try {
      ecdh.setPrivateKey(key);
    } catch (e) {
      if (n >= 9) throw e;
      continue;
    }
    derived = { from: secret, publicKey: ecdh.getPublicKey("base64url"), privateKey: key.toString("base64url") };
    return derived;
  }
}

function vapid(): (Pair & { subject: string }) | null {
  const publicKey = process.env.VAPID_PUBLIC_KEY || process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY, privateKey = process.env.VAPID_PRIVATE_KEY;
  const secret = process.env.UNSUBSCRIBE_SECRET;
  const pair = publicKey && privateKey ? { publicKey, privateKey } : secret ? derivedPair(secret) : null;   // never half of one and half of the other
  return pair && { publicKey: pair.publicKey, privateKey: pair.privateKey, subject: process.env.VAPID_SUBJECT || siteUrl() };
}

export const pushConfigured = (): boolean => vapid() !== null;
/** What a browser subscribes with (not a secret); null = phone alerts are off on this server. */
export const pushPublicKey = (): string | null => vapid()?.publicKey ?? null;

/** One push to one device. "gone" = the push service says the subscription no longer exists (404/410): delete it. */
export async function sendPush(sub: PushSub, payload: PushPayload): Promise<PushResult> {
  const v = vapid();
  if (!v) return "failed";
  try {
    await sendNotification(sub, JSON.stringify(payload), {
      vapidDetails: v,
      TTL: 6 * 3600,   // an alert older than the next daily check is stale
      timeout: 8_000,
    });
    return "sent";
  } catch (e) {
    const code = (e as { statusCode?: number }).statusCode;
    if (code === 404 || code === 410) return "gone";
    console.error("[alerts/push] send failed:", code ?? (e as Error).name);   // never the endpoint or the keys: they address the phone
    return "failed";
  }
}

/** The first alert, sent the moment a device is added, so nobody has to wait for a real one to know it works. True = the push service took it. */
export const sendHello = async (sub: PushSub): Promise<boolean> =>
  (await sendPush(sub, { title: "Phone alerts are on", body: "This is where your Kismet alerts will show up.", url: "/alerts" })) === "sent";

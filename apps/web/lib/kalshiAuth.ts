// Kalshi API request signing (docs/18 §5.3). Server only. Needed for POST /multivariate_event_collections/{ticker},
// the call that creates or returns a combo market. KALSHI_API_KEY_ID + KALSHI_PRIVATE_KEY (PEM; literal "\n" is fine).
// Signature = base64(sign(timestampMs + METHOD + path)), path = URL path with /trade-api/v2, no query string.
import "server-only";
import { constants, createPrivateKey, sign, type KeyObject } from "node:crypto";

let cached: { pem: string; key: KeyObject | null } | null = null;
const loadKey = (): KeyObject | null => {
  const raw = process.env.KALSHI_PRIVATE_KEY;
  if (!raw) return null;
  if (cached?.pem === raw) return cached.key;
  let key: KeyObject | null = null;
  try {
    key = createPrivateKey(raw.trim().replace(/^["']|["']$/g, "").replace(/\\n/g, "\n"));
  } catch {
    console.warn("[kalshi auth] KALSHI_PRIVATE_KEY could not be read as a PEM private key");
  }
  cached = { pem: raw, key };
  return key;
};

export const kalshiAuthConfigured = (): boolean => !!process.env.KALSHI_API_KEY_ID?.trim() && loadKey() !== null;

/** The three Kalshi auth headers for a request, or null when no usable key is set. Never throws. */
export function kalshiAuthHeaders(method: string, url: string, now: number = Date.now()): Record<string, string> | null {
  const id = process.env.KALSHI_API_KEY_ID?.trim();
  const key = loadKey();
  if (!id || !key) return null;
  try {
    const ts = String(now);
    const msg = Buffer.from(ts + method.toUpperCase() + new URL(url).pathname);
    const sig = key.asymmetricKeyType === "ed25519"
      ? sign(null, msg, key)
      : sign("sha256", msg, { key, padding: constants.RSA_PKCS1_PSS_PADDING, saltLength: constants.RSA_PSS_SALTLEN_DIGEST });
    return { "KALSHI-ACCESS-KEY": id, "KALSHI-ACCESS-TIMESTAMP": ts, "KALSHI-ACCESS-SIGNATURE": sig.toString("base64") };
  } catch {
    console.warn("[kalshi auth] signing failed");
    return null;
  }
}

// Dec 23: no phone alert could ever be sent. The other tests replace sendPush, so nothing ran the real web-push package.
// This one does, up to the HTTPS request (nothing leaves the machine).
import { createECDH, createPublicKey, randomBytes, verify } from "node:crypto";
import { EventEmitter } from "node:events";
import https from "node:https";
import { generateVAPIDKeys } from "web-push";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { pushPublicKey, sendHello, sendPush } from "@/lib/alerts-push";

const phone = createECDH("prime256v1");
phone.generateKeys();
const sub = { endpoint: "https://push.example.test/send/abc", keys: { p256dh: phone.getPublicKey("base64url"), auth: randomBytes(16).toString("base64url") } };
const payload = { title: "Closing soon", body: "Your saved bet starts in 1 hour.", url: "/watchlist" };

function answer(statusCode: number) {
  return vi.spyOn(https, "request").mockImplementation(((_o: unknown, cb: (r: unknown) => void) => {
    const req = Object.assign(new EventEmitter(), {
      write: () => true, destroy: () => {},
      end: () => { const res = Object.assign(new EventEmitter(), { statusCode, headers: {} }); cb(res); res.emit("end"); },
    });
    return req;
  }) as never);
}

describe("sendPush with the real web-push package", () => {
  beforeEach(() => {
    const k = generateVAPIDKeys();
    vi.stubEnv("VAPID_PUBLIC_KEY", k.publicKey);
    vi.stubEnv("VAPID_PRIVATE_KEY", k.privateKey);
    vi.stubEnv("VAPID_SUBJECT", "https://example.test");
  });
  afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

  it("sends an encrypted, signed push to the phone's address", async () => {
    const req = answer(201);
    expect(await sendPush(sub, payload)).toBe("sent");
    const o = req.mock.calls[0]![0] as unknown as { hostname: string; path: string; method: string; headers: Record<string, string> };
    expect(o).toMatchObject({ hostname: "push.example.test", path: "/send/abc", method: "POST" });
    expect(o.headers.Authorization).toMatch(/^vapid t=/);
  });
  it("the first alert says whether the push service took it", async () => {
    answer(201);
    expect(await sendHello(sub)).toBe(true);
    vi.restoreAllMocks();
    answer(403);
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await sendHello(sub)).toBe(false);
  });
  it("a phone that turned alerts off is gone, a push service error is failed", async () => {
    answer(410);
    expect(await sendPush(sub, payload)).toBe("gone");
    vi.restoreAllMocks();
    answer(500);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await sendPush(sub, payload)).toBe("failed");
    expect(log.mock.calls.flat().join(" ")).toBe("[alerts/push] send failed: 500");   // says why, never the phone's address
  });
});

// Dec 23: the VAPID variables were never set in Vercel, so the server makes its own pair from a secret it already has.
describe("the pair derived from UNSUBSCRIBE_SECRET", () => {
  beforeEach(() => {
    for (const k of ["VAPID_PUBLIC_KEY", "NEXT_PUBLIC_VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY", "VAPID_SUBJECT"]) vi.stubEnv(k, "");
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://kismet.test");
  });
  afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

  it("is the same on every server, and another secret gives another pair", () => {
    vi.stubEnv("UNSUBSCRIBE_SECRET", "a".repeat(64));
    const a = pushPublicKey();
    vi.stubEnv("UNSUBSCRIBE_SECRET", "b".repeat(64));
    expect(pushPublicKey()).not.toBe(a);
    vi.stubEnv("UNSUBSCRIBE_SECRET", "a".repeat(64));
    expect(pushPublicKey()).toBe(a);
    expect(a).toBe("BAQJsTigDwZlWPjvyCYNjnpC7eM8oJCVJ3aW30T09FBJIHjX8OLOx5rNyduA3iA0GQDLSdlpezkANg6ap9aIrKM");   // pinned: a change here would cut off every phone already subscribed
  });

  it("signs pushes the public key verifies, as the push service does", async () => {
    vi.stubEnv("UNSUBSCRIBE_SECRET", "a".repeat(64));
    const req = answer(201);
    expect(await sendPush(sub, payload)).toBe("sent");
    const auth = (req.mock.calls[0]![0] as unknown as { headers: Record<string, string> }).headers.Authorization!;
    const [, jwt, k] = /^vapid t=([^,]+), k=(.+)$/.exec(auth)!;
    expect(k).toBe(pushPublicKey());
    const [head, body, sig] = jwt!.split(".");
    const point = Buffer.from(k!, "base64url");
    const key = createPublicKey({ format: "jwk", key: { kty: "EC", crv: "P-256", x: point.subarray(1, 33).toString("base64url"), y: point.subarray(33).toString("base64url") } });
    expect(verify("sha256", Buffer.from(`${head}.${body}`), { key, dsaEncoding: "ieee-p1363" }, Buffer.from(sig!, "base64url"))).toBe(true);
    expect(JSON.parse(Buffer.from(body!, "base64url").toString())).toMatchObject({ aud: "https://push.example.test", sub: "https://kismet.test" });
  });
});

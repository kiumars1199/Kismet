import { afterEach, describe, expect, it, vi } from "vitest";
import { constants, generateKeyPairSync, verify } from "node:crypto";
import { kalshiAuthConfigured, kalshiAuthHeaders, kalshiKeyProblem } from "./kalshiAuth";

const URL_ = "https://api.elections.kalshi.com/trade-api/v2/multivariate_event_collections/KXMVE?x=1";
const MSG = "1765000000000POST/trade-api/v2/multivariate_event_collections/KXMVE";

describe("kalshiAuth", () => {
  afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

  it("signs ts+METHOD+path (no query) with Ed25519", () => {
    const { privateKey, publicKey } = generateKeyPairSync("ed25519");
    vi.stubEnv("KALSHI_API_KEY_ID", "kid");
    vi.stubEnv("KALSHI_PRIVATE_KEY", privateKey.export({ type: "pkcs8", format: "pem" }) as string);
    expect(kalshiAuthConfigured()).toBe(true);
    const h = kalshiAuthHeaders("post", URL_, 1765000000000)!;
    expect(h["KALSHI-ACCESS-KEY"]).toBe("kid");
    expect(h["KALSHI-ACCESS-TIMESTAMP"]).toBe("1765000000000");
    expect(verify(null, Buffer.from(MSG), publicKey, Buffer.from(h["KALSHI-ACCESS-SIGNATURE"], "base64"))).toBe(true);
  });

  it("signs with RSA-PSS SHA-256 and accepts a \\n-escaped PEM", () => {
    const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const pem = (privateKey.export({ type: "pkcs8", format: "pem" }) as string).trim().replace(/\n/g, "\\n");
    vi.stubEnv("KALSHI_API_KEY_ID", "kid");
    vi.stubEnv("KALSHI_PRIVATE_KEY", pem);
    const h = kalshiAuthHeaders("POST", URL_, 1765000000000)!;
    expect(verify("sha256", Buffer.from(MSG), { key: publicKey, padding: constants.RSA_PKCS1_PSS_PADDING, saltLength: constants.RSA_PSS_SALTLEN_DIGEST }, Buffer.from(h["KALSHI-ACCESS-SIGNATURE"], "base64"))).toBe(true);
  });

  // Dec 23: the live keys were set, and the site said "no usable key"
  it("reads a key however it was pasted: line breaks as spaces, gone, Windows ones, or no BEGIN/END lines", () => {
    const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    vi.stubEnv("KALSHI_API_KEY_ID", "kid");
    for (const type of ["pkcs1", "pkcs8"] as const) {
      const pem = privateKey.export({ type, format: "pem" }) as string, body = pem.split("\n").filter((l) => !l.startsWith("-----"));
      for (const pasted of [pem, pem.replace(/\n/g, " "), pem.replace(/\n/g, ""), pem.replace(/\n/g, "\r\n"), pem.replace(/\n/g, "\\r\\n"), body.join("\n"), body.join(" "), `"${pem.replace(/\n/g, " ").trim()}"`]) {
        vi.stubEnv("KALSHI_PRIVATE_KEY", pasted);
        const h = kalshiAuthHeaders("POST", URL_, 1765000000000);
        expect(h && verify("sha256", Buffer.from(MSG), { key: publicKey, padding: constants.RSA_PKCS1_PSS_PADDING, saltLength: constants.RSA_PSS_SALTLEN_DIGEST }, Buffer.from(h["KALSHI-ACCESS-SIGNATURE"]!, "base64"))).toBe(true);
      }
    }
  });

  it("says which setting is wrong, never what is in it", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    for (const [id, key, says] of [["", "x", "no key ID set"], ["kid", " ", "no private key set"], ["kid", "zzz", "private key can't be read"]]) {
      vi.stubEnv("KALSHI_API_KEY_ID", id!); vi.stubEnv("KALSHI_PRIVATE_KEY", key!);
      expect(kalshiKeyProblem()).toBe(says);
      expect(kalshiAuthConfigured()).toBe(false);
    }
  });

  it("is not configured without env, and a bad key warns once without leaking it", () => {
    vi.stubEnv("KALSHI_API_KEY_ID", "");
    vi.stubEnv("KALSHI_PRIVATE_KEY", "");
    expect(kalshiAuthConfigured()).toBe(false);
    expect(kalshiAuthHeaders("POST", URL_)).toBeNull();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubEnv("KALSHI_API_KEY_ID", "kid");
    vi.stubEnv("KALSHI_PRIVATE_KEY", "-----BEGIN PRIVATE KEY-----\nnot-a-key-zzz\n-----END PRIVATE KEY-----");
    expect(kalshiAuthConfigured()).toBe(false);
    expect(kalshiAuthHeaders("POST", URL_)).toBeNull();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(warn.mock.calls)).not.toContain("not-a-key-zzz");
  });
});

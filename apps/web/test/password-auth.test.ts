// T-275: email + password sign-in, sign-up and reset. Validation, per-address rate limits, no account enumeration,
// the "Confirm email" fail-closed check, and the reset marker the set-password route requires.
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

type Sb = { error: { status?: number; code?: string; message: string } | null; data?: unknown };
const h = vi.hoisted(() => ({
  user: null as null | { id: string; email: string },
  accounts: new Map<string, string>(),   // email → password
  autoConfirm: false,
  deleted: [] as string[],
  updated: [] as string[],
  resets: [] as string[],
  jar: new Map<string, string>(),
  outage: null as null | { status?: number; code?: string; message: string },
  updateError: null as null | { status?: number; code?: string; message: string },   // the account service itself failing: unreachable (no status) or 5xx
  confirms: [] as string[],                                          // "confirm your email" emails sent (new addresses only)
  links: [] as { email: string; create: boolean; to: string }[],     // sign-in links sent
  linkFails: false,
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (n: string) => (h.jar.has(n) ? { name: n, value: h.jar.get(n)! } : undefined),
    set: (n: string, v: string) => void h.jar.set(n, v),
    delete: (n: string) => void h.jar.delete(n),
    getAll: () => [...h.jar].map(([name, value]) => ({ name, value })),
  }),
  headers: async () => new Headers(),
}));
vi.mock("@/lib/auth/server", () => ({
  COOKIE_OPTIONS: {},
  authEnabled: () => true,
  sameOrigin: () => true,
  safeNext: (n?: string) => n ?? "/",
  getUser: async () => h.user,
  getMe: async () => ({ user: h.user, tier: "free" }),
  supabaseAdmin: () => ({ auth: { admin: { deleteUser: async (id: string) => { h.deleted.push(id); return { error: null }; } } } }),
  supabaseServer: async () => ({
    auth: {
      signUp: async ({ email }: { email: string }): Promise<Sb> => {
        if (h.outage) return { data: { user: null, session: null }, error: h.outage };
        // as Supabase answers: an address with a confirmed account comes back looking new, but with no identities, and gets no email
        const user = { id: `new-${email}`, email, identities: h.accounts.has(email) ? [] : [{ id: `new-${email}`, provider: "email" }] };
        if (!h.accounts.has(email)) h.confirms.push(email);
        return h.autoConfirm ? { data: { user, session: { access_token: "x" } }, error: null } : { data: { user, session: null }, error: null };
      },
      signInWithOtp: async ({ email, options }: { email: string; options: { shouldCreateUser: boolean; emailRedirectTo: string } }): Promise<Sb> => {
        if (h.linkFails) return { error: { status: 500, message: "smtp down" } };
        h.links.push({ email, create: options.shouldCreateUser, to: options.emailRedirectTo });
        return { error: null };
      },
      signInWithPassword: async ({ email, password }: { email: string; password: string }): Promise<Sb> =>
        h.outage ? { data: { user: null, session: null }, error: h.outage } : h.accounts.get(email) === password
          ? { data: { user: { id: `id-${email}`, email }, session: {} }, error: null }
          : { data: { user: null, session: null }, error: { status: 400, code: "invalid_credentials", message: "Invalid login credentials" } },
      resetPasswordForEmail: async (email: string): Promise<Sb> => {
        if (h.outage) return { error: h.outage };
        if (!h.accounts.has(email)) return { error: { status: 404, message: "User not found" } };
        h.resets.push(email);
        return { error: null };
      },
      updateUser: async ({ password }: { password: string }): Promise<Sb> => { if (h.updateError) return { data: {}, error: h.updateError }; h.updated.push(password); return { data: {}, error: null }; },
      signOut: async () => ({ error: null }),
    },
  }),
}));
vi.mock("botid/server", () => ({ checkBotId: async () => ({ isBot: false }) }));
vi.mock("@/lib/auth/terms", () => ({ rememberTerms: async () => {}, takeTerms: async () => null }));
vi.mock("@/lib/auth/finish", () => ({ finishSignIn: async (_s: unknown, _u: unknown, next: string) => next }));
vi.mock("@/lib/settings", () => ({ getSettings: async () => ({ signups_open: true }) }));

vi.stubEnv("VERCEL", "1");   // per-IP keys from x-real-ip, so per-address limits are what's tested
vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-service-role-key");

const abuse = await import("@/lib/abuse");
const pw = await import("@/lib/auth/password");
const { POST: password } = await import("@/app/api/auth/password/route");
const { POST: reset } = await import("@/app/api/auth/reset/route");
const { POST: update } = await import("@/app/api/auth/password/update/route");

let ip = 0;
const post = (path: string, body: unknown) => new Request(`http://t${path}`, {
  method: "POST", body: JSON.stringify(body),
  headers: { "content-type": "application/json", origin: "http://t", "x-real-ip": `10.0.${Math.floor(++ip / 250)}.${ip % 250}` },
});
const signin = (email: string, p: string) => password(post("/api/auth/password", { action: "signin", email, password: p, accept: true }));
const signup = (email: string, p = "correct horse") => password(post("/api/auth/password", { action: "signup", email, password: p, accept: true }));

beforeEach(() => {
  abuse.setLimiter(abuse.memoryLimiter());
  h.user = null; h.outage = null; h.updateError = null; h.autoConfirm = false; h.deleted = []; h.updated = []; h.resets = []; h.jar.clear();
  h.confirms = []; h.links = []; h.linkFails = false;
  h.accounts = new Map([["known@x.test", "correct horse"]]);
});
afterAll(() => { abuse.setLimiter(undefined); vi.unstubAllEnvs(); });

describe("password length (8–72)", () => {
  it("rejects 7 and 73 characters on sign-up and sign-in, accepts 8 and 72", async () => {
    for (const p of ["a".repeat(7), "a".repeat(73)]) {
      expect((await signup(`len-${p.length}@x.test`, p)).status).toBe(400);
      expect((await signin("known@x.test", p)).status).toBe(400);
    }
    expect((await signup("eight@x.test", "a".repeat(8))).status).toBe(200);
    expect((await signup("seventytwo@x.test", "a".repeat(72))).status).toBe(200);
    expect(pw.Password.safeParse("a".repeat(7)).success).toBe(false);
    expect(pw.Password.safeParse("a".repeat(73)).success).toBe(false);
  });
  it("the set-password route applies the same rule", async () => {
    h.user = { id: "u1", email: "known@x.test" };
    await pw.markResetProof("u1");
    expect((await update(post("/api/auth/password/update", { password: "a".repeat(7) }))).status).toBe(400);
    expect((await update(post("/api/auth/password/update", { password: "a".repeat(73) }))).status).toBe(400);
    expect(h.updated).toEqual([]);
  });
});

// Dec 26: eight taps of the space bar passed "at least 8 characters" and made an account.
describe("a new password can't be only spaces", () => {
  const SAYS = "A password can't be only spaces. Use at least 8 characters.";
  it.each([" ".repeat(8), " ".repeat(40), "\t \t \t \t ", "\u00a0".repeat(8)])("sign-up refuses %j, and says why", async (blank) => {
    const r = await signup("new@x.test", blank);
    expect(r.status).toBe(400);
    expect(await r.json()).toEqual({ error: SAYS });
  });
  it("it is refused before an email is counted or sent", async () => {
    for (let i = 0; i < 5; i++) expect((await signup("new@x.test", " ".repeat(8))).status).toBe(400);
    expect((await signup("new@x.test")).status).toBe(200);   // the per-address email budget is untouched
  });
  it("spaces inside or around a real password are fine: a passphrase is a good password", async () => {
    expect((await signup("a@x.test", "correct horse battery")).status).toBe(200);
    expect((await signup("b@x.test", "  padded 1  ")).status).toBe(200);
  });
  it("set a new password refuses it too, and keeps the reset link usable", async () => {
    h.user = { id: "u1", email: "known@x.test" };
    await pw.markResetProof("u1");
    const r = await update(post("/api/auth/password/update", { password: " ".repeat(8) }));
    expect(r.status).toBe(400);
    expect(await r.json()).toEqual({ error: SAYS });
    expect(h.updated).toEqual([]);
    expect((await update(post("/api/auth/password/update", { password: "new password 1" }))).status).toBe(200);
  });
  it("logging in never asks it: an account that already has such a password still gets in", async () => {
    h.accounts.set("old@x.test", " ".repeat(8));
    expect((await signin("old@x.test", " ".repeat(8))).status).toBe(200);
  });
});

describe("rate limits", () => {
  it("sign-in: 5 tries per address per 15 min (auth_password), whatever the IP", async () => {
    for (let i = 0; i < 5; i++) expect((await signin("known@x.test", `wrong-pass-${i}`)).status).toBe(401);
    const res = await signin("KNOWN@x.test", "correct horse");   // right password, same address (any case): still waits
    expect(res.status).toBe(429);
    expect(Number(res.headers.get("retry-after"))).toBeGreaterThan(0);
    expect((await signin("other@x.test", "whatever-123")).status).toBe(401);   // another address is unaffected
  });
  it("sign-up and reset emails share the per-address email budget (auth_email)", async () => {
    for (let i = 0; i < 3; i++) expect((await signup("budget@x.test")).status).toBe(200);
    for (let i = 0; i < 2; i++) expect((await reset(post("/api/auth/reset", { email: "budget@x.test" }))).status).toBe(200);
    expect((await signup("budget@x.test")).status).toBe(429);
    expect((await reset(post("/api/auth/reset", { email: "Budget@x.test" }))).status).toBe(429);
  });
  it("password guesses don't use up the email budget", async () => {
    for (let i = 0; i < 5; i++) await signin("known@x.test", `wrong-pass-${i}`);
    expect((await reset(post("/api/auth/reset", { email: "known@x.test" }))).status).toBe(200);
  });
});

describe("no account enumeration", () => {
  it("reset: the same answer for a known and an unknown address", async () => {
    const a = await reset(post("/api/auth/reset", { email: "known@x.test" }));
    const b = await reset(post("/api/auth/reset", { email: "nobody@x.test" }));
    expect([a.status, b.status]).toEqual([200, 200]);
    expect(await a.json()).toEqual(await b.json());
    expect(h.resets).toEqual(["known@x.test"]);   // only the real account got an email
  });
  it("sign-up: the same answer for a known and an unknown address", async () => {
    const a = await signup("known@x.test");
    const b = await signup("fresh@x.test");
    expect([a.status, b.status]).toEqual([200, 200]);
    expect(await a.json()).toEqual(await b.json());
  });
  // Dec 27: "Check your email, open the link we sent" was shown to an address that already had an account, and no email was sent: someone
  // who forgot they had an account waited for nothing. They get a sign-in link now. What the page answers is unchanged.
  it("sign-up with an address that has an account: a sign-in link goes to it, and never makes an account", async () => {
    const res = await password(post("/api/auth/password", { action: "signup", email: "Known@X.test", password: "some other pass", accept: true, next: "/pricing?start=pro_yearly" }));
    expect([res.status, await res.json()]).toEqual([200, { ok: true, confirm: true }]);
    expect(h.links).toEqual([{ email: "known@x.test", create: false, to: "http://t/auth/callback?next=%2Fpricing%3Fstart%3Dpro_yearly" }]);
    expect(h.confirms).toEqual([]);
    expect(h.accounts.get("known@x.test")).toBe("correct horse");   // the password typed here is not set on the account
    expect(h.updated).toEqual([]);
  });
  it("a new address gets the confirmation email only, no sign-in link", async () => {
    await signup("fresh@x.test");
    expect(h.confirms).toEqual(["fresh@x.test"]);
    expect(h.links).toEqual([]);
  });
  it("the link failing to send changes nothing in the answer", async () => {
    h.linkFails = true;
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    const a = await signup("known@x.test");
    const b = await signup("fresh@x.test");
    quiet.mockRestore();
    expect([a.status, b.status]).toEqual([200, 200]);
    expect(await a.json()).toEqual(await b.json());
  });
  it("it counts in the address's email budget: the sixth sign-up in 15 minutes sends nothing", async () => {
    for (let i = 0; i < 5; i++) await signup("known@x.test");
    expect(h.links).toHaveLength(5);
    const sixth = await signup("known@x.test");
    expect(sixth.status).toBe(429);
    expect(h.links).toHaveLength(5);
  });
  it("sign-in: wrong password and unknown address read the same", async () => {
    const a = await signin("known@x.test", "not the password");
    const b = await signin("nobody@x.test", "not the password");
    expect([a.status, b.status]).toEqual([401, 401]);
    expect(await a.json()).toEqual({ error: "Wrong email or password." });
    expect(await b.json()).toEqual({ error: "Wrong email or password." });
  });
  it("sign-in with the right password returns where to go", async () => {
    const res = await password(post("/api/auth/password", { action: "signin", email: "known@x.test", password: "correct horse", next: "/markets" }));
    expect(await res.json()).toEqual({ ok: true, to: "/markets" });
  });
});

describe("sign-up needs Supabase 'Confirm email'", () => {
  it("a sign-up that comes back with a session is undone: user deleted, 503", async () => {
    h.autoConfirm = true;
    const res = await signup("claim@x.test");
    expect(res.status).toBe(503);
    expect(h.deleted).toEqual(["new-claim@x.test"]);
  });
  it("the 18+/Terms box is required", async () => {
    const res = await password(post("/api/auth/password", { action: "signup", email: "a@x.test", password: "correct horse" }));
    expect(res.status).toBe(400);
  });
});

describe("set a new password needs the reset marker", () => {
  const set = () => update(post("/api/auth/password/update", { password: "new password 1" }));
  beforeEach(() => { h.user = { id: "u1", email: "known@x.test" }; });

  it("signed in without a reset link: 401", async () => {
    expect((await set()).status).toBe(401);
    expect(h.updated).toEqual([]);
  });
  it("signed out: 401 even with a marker", async () => {
    await pw.markResetProof("u1");
    h.user = null;
    expect((await set()).status).toBe(401);
  });
  it("a hand-made or tampered marker: 401", async () => {
    h.jar.set(pw.RESET_COOKIE, String(Date.now()));   // the old unsigned format
    expect((await set()).status).toBe(401);
    await pw.markResetProof("u1");
    const [uid, , mac] = h.jar.get(pw.RESET_COOKIE)!.split(".");
    h.jar.set(pw.RESET_COOKIE, `${uid}.${Date.now() + 1000}.${mac}`);   // pushed the time forward
    expect((await set()).status).toBe(401);
  });
  it("another account's marker: 401", async () => {
    await pw.markResetProof("u2");
    expect((await set()).status).toBe(401);
  });
  it("an expired marker (over 15 min): 401", async () => {
    await pw.markResetProof("u1", Date.now() - 16 * 60_000);
    expect((await set()).status).toBe(401);
  });
  // Jan 1: the password the account already has (autofill offers it) was answered with "Choose a stronger password."
  it("the password the account already has: says so, and the reset link stays usable", async () => {
    await pw.markResetProof("u1");
    h.updateError = { status: 422, code: "same_password", message: "New password should be different from the old password." };
    const res = await set();
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("That is the password this account already has. Choose a different one.");
    h.updateError = { status: 422, code: "weak_password", message: "Password is known to be weak" };
    expect((await (await set()).json()).error).toBe("Choose a stronger password.");
    h.updateError = null;
    expect((await set()).status).toBe(200);
  });
  it("a fresh marker for this account: saved, then the marker is used up", async () => {
    await pw.markResetProof("u1");
    expect((await set()).status).toBe(200);
    expect(h.updated).toEqual(["new password 1"]);
    expect((await set()).status).toBe(401);
  });
  // Jan 1: a reload of the page right after saving read "The link may have expired". A second marker lets the page say what happened.
  it("saving leaves a 'changed' marker for this account only, which is not a reset proof and ends with the next reset", async () => {
    expect(await pw.hasResetDone("u1")).toBe(false);
    await pw.markResetProof("u1");
    expect((await set()).status).toBe(200);
    expect(await pw.hasResetDone("u1")).toBe(true);
    expect(await pw.hasResetDone("u2")).toBe(false);
    const done = h.jar.get(pw.RESET_COOKIE)!;
    expect(done.startsWith("done.u1.")).toBe(true);
    expect(pw.validResetDone(done, "u1", Date.now() + 16 * 60_000), "over 15 minutes old").toBe(false);
    // it opens nothing: as it is, or with its label cut off to look like a proof
    expect((await set()).status).toBe(401);
    h.jar.set(pw.RESET_COOKIE, done.slice(5));
    expect((await set()).status).toBe(401);
    // and a proof does not read as "changed"
    await pw.markResetProof("u1");
    expect(await pw.hasResetDone("u1"), "a new reset has begun").toBe(false);
    expect(pw.validResetDone(`done.${h.jar.get(pw.RESET_COOKIE)}`, "u1"), "a proof with the label put on").toBe(false);
  });
});

// Dec 26: with the account service down, Log in said "Wrong email or password." (people reset a password that was right), and Sign up and
// "Forgot password?" said to check for an email that was never sent.
describe("the account service itself fails", () => {
  const OUTAGES = [{ message: "fetch failed" }, { status: 0, message: "fetch failed" }, { status: 500, message: "Error sending confirmation email" }, { status: 503, message: "unavailable" }];
  it("log in: says it's us, never 'Wrong email or password', for a right or a wrong password", async () => {
    for (const outage of OUTAGES) for (const p of ["correct horse", "not the password"]) {
      h.outage = outage;
      const res = await signin("known@x.test", p);
      expect(res.status, JSON.stringify(outage)).toBe(503);
      const { error } = await res.json();
      expect(error).toMatch(/It's us, not your password/);
      expect(error).not.toMatch(/Wrong email/);
      abuse.setLimiter(abuse.memoryLimiter());
    }
  });
  it("sign up: says the account wasn't created, never 'check your email'", async () => {
    for (const outage of OUTAGES) {
      h.outage = outage;
      const res = await signup(`new-${OUTAGES.indexOf(outage)}@x.test`);
      expect(res.status, JSON.stringify(outage)).toBe(503);
      const body = await res.json();
      expect(body.confirm).toBeUndefined();
      expect(body.error).toMatch(/Couldn't create your account just now/);
    }
  });
  // Jan 1: an address the service refuses to send to fell through to "Check your email", for an email that was never sent
  it("sign up with an address that can't receive mail: says so, the same whether or not an account exists, never 'check your email'", async () => {
    h.outage = { status: 400, code: "email_address_invalid", message: 'Email address "a@dead.test" is invalid' };
    const answers = [];
    for (const email of ["known@x.test", "nobody@dead.test"]) {
      const res = await signup(email);
      expect(res.status).toBe(400);
      const body = await res.json();
      expect(body.confirm).toBeUndefined();
      answers.push(body.error);
    }
    expect(answers).toEqual(Array(2).fill("That email address can't receive mail. Check it for a typo, or use another one."));
  });
  it("forgot password: says the email wasn't sent", async () => {
    for (const outage of OUTAGES) {
      h.outage = outage;
      const res = await reset(post("/api/auth/reset", { email: `known${OUTAGES.indexOf(outage)}@x.test` }));
      expect(res.status, JSON.stringify(outage)).toBe(503);
      expect((await res.json()).error).toMatch(/Couldn't send the reset email just now/);
    }
  });
  it("an ordinary refusal still gives the same answer as before: nothing about accounts leaks", async () => {
    h.outage = { status: 422, message: "Email address is invalid" };
    expect(await (await signup("odd@x.test")).json()).toEqual({ ok: true, confirm: true });
    h.outage = null;
    expect((await signin("known@x.test", "not the password")).status).toBe(401);
    expect(await (await reset(post("/api/auth/reset", { email: "nobody@x.test" }))).json()).toEqual({ ok: true });   // 404 from the service: still "sent"
  });
});

// Jan 1: a page address over 512 characters turned the whole form down as "Enter a valid email and password." on every try
describe("a return address too long to carry", () => {
  const long = `/?view=flags&t=${"sports.nfl,".repeat(60)}`;
  it("does not refuse the log-in: they get in, and land on Today", async () => {
    expect(long.length).toBeGreaterThan(512);
    const res = await password(post("/api/auth/password", { action: "signin", email: "known@x.test", password: "correct horse", accept: true, next: long }));
    expect(res.status).toBe(200);
    expect(JSON.stringify(await res.json())).not.toContain("sports.nfl");
  });
  it("nor the emailed link", async () => {
    const { POST: link } = await import("@/app/api/auth/magic-link/route");
    const res = await link(post("/api/auth/magic-link", { email: "known@x.test", accept: true, next: long }));
    expect(res.status).toBe(200);
    expect(h.links.at(-1)!.to).not.toContain("sports.nfl");
  });
  it("a short one is still carried", async () => {
    const { POST: link } = await import("@/app/api/auth/magic-link/route");
    await link(post("/api/auth/magic-link", { email: "known@x.test", accept: true, next: "/pricing" }));
    expect(h.links.at(-1)!.to).toContain("pricing");
  });
});


// Jan 1: the form's own check lets a few addresses through that the server's does not. The server then blamed the whole form.
describe("an address the server turns down is said to be the address", () => {
  const WRONG = "That email address doesn't look right. Check it and try again.";
  for (const email of ["sam..lee@gmail.com", "sam.@gmail.com"]) {
    it(`${email}: the emailed link, with the box ticked, does not ask for the tick`, async () => {
      const { POST: link } = await import("@/app/api/auth/magic-link/route");
      const res = await link(post("/api/auth/magic-link", { email, accept: true, next: "/" }));
      expect(res.status).toBe(400);
      expect((await res.json()).error).toBe(WRONG);
    });
    it(`${email}: a sign-up with a fine password does not blame the password`, async () => {
      const res = await password(post("/api/auth/password", { action: "signup", email, password: "correct horse 9", accept: true, next: "/" }));
      expect(res.status).toBe(400);
      expect((await res.json()).error).toBe(WRONG);
    });
  }
  it("a fine address with no tick still asks for the tick; a short password is still said to be short", async () => {
    const { POST: link } = await import("@/app/api/auth/magic-link/route");
    expect((await (await link(post("/api/auth/magic-link", { email: "ok@x.test", next: "/" }))).json()).error).toBe("Enter a valid email and tick the box");
    expect((await (await password(post("/api/auth/password", { action: "signin", email: "sam..lee@gmail.com", password: "short", accept: true, next: "/" }))).json()).error).toBe("Use at least 8 characters for the password.");
  });
  it("a password turned down for its length says so, and not \"a valid email\" (Jan 2)", async () => {
    const res = await password(post("/api/auth/password", { action: "signup", email: "ok@x.test", password: "p".repeat(80), accept: true, next: "/" }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("That password can't be used. Use 8 to 72 characters.");
    const login = await password(post("/api/auth/password", { action: "signin", email: "ok@x.test", password: "p".repeat(80), accept: true, next: "/" }));
    expect((await login.json()).error).toBe("Wrong email or password.");   // logging in: no account has one that long
  });
});

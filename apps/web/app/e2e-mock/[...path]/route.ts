// e2e only (S7, account delete): in-memory stand-ins for Supabase (GoTrue + the PostgREST calls this app makes)
// and Stripe (checkout, portal, subscriptions), so the paid flows run without keys. 404 unless e2eMockOn() (lib/e2e-mock.ts): E2E_MOCK=1 in
// dev/test, or in a production build only with E2E_PROD_BUILD=1 too, and never on Vercel. Stripe's SDK reaches /v1/* here through the next.config rewrite.
import { e2eMockOn } from "@/lib/e2e-mock";
import { randomUUID } from "node:crypto";
import Stripe from "stripe";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Row = Record<string, unknown>;
type User = { id: string; email: string; created_at: string; confirmed: boolean; password?: string };
type Code = { email: string; kind: "magiclink" | "signup" | "recovery" };
const g = globalThis as unknown as { __e2eMock?: ReturnType<typeof fresh> };
const fresh = () => ({
  users: new Map<string, User>(),                 // id → user
  codes: new Map<string, Code>(),                 // auth code (or "hash:" + token hash) → email + link kind
  dbDown: new Set<string>(),                      // emails whose own database reads and writes get 503 (/_dbdown), as when the database is down
  inbox: new Map<string, string>(),               // email → last link emailed (sign-in, sign-up confirmation, reset)
  templateInbox: new Map<string, string>(),       // the same email with the link our Supabase templates send (token_hash, any browser)
  refresh: new Map<string, string>(),             // refresh token → user id
  tables: new Map<string, Row[]>(),
  stripe: { sessions: new Map<string, Row>(), subs: new Map<string, Row>(), replays: new Map<string, Row>() },
});
const db = () => (g.__e2eMock ??= fresh());
const table = (t: string) => db().tables.get(t) ?? (db().tables.set(t, []), db().tables.get(t)!);

const enabled = () => e2eMockOn();
const json = (body: unknown, status = 200) => Response.json(body, { status });
const b64u = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");

type Ctx = { params: Promise<{ path: string[] }> };
const handle = async (req: Request, { params }: Ctx) => {
  if (!enabled()) return new Response("Not found", { status: 404 });
  const [svc, ...rest] = (await params).path;
  if (svc === "supabase") return supabase(req, rest);
  if (svc === "stripe") return stripe(req, rest);
  if (svc === "kalshi") return kalshi(req, rest);
  return json({ error: "unknown mock" }, 404);
};
export { handle as GET, handle as HEAD, handle as POST, handle as PUT, handle as PATCH, handle as DELETE };

// ------------------------------------------------------------------ Kalshi (K1: GET /markets?tickers=a,b,...)
/** Known live quotes, in Kalshi's own `*_dollars` encoding (strings; one is sub-cent). Any other ticker is not answered, so the page keeps
 *  its crawled price and says how old it is. e2e-paid/k1-kalshi-first.spec.ts asserts the page shows exactly these. */
const KALSHI_QUOTES: Record<string, { yes_ask_dollars: string; no_ask_dollars: string }> = {
  "KXNFLGAME-26DEC00-X": { yes_ask_dollars: "0.8200", no_ask_dollars: "0.1900" },
  "KXINXU-26DEC17-X": { yes_ask_dollars: "0.5250", no_ask_dollars: "0.4800" },
  // Live page (step 8): two games in progress. 0.5250 is sub-cent on purpose (52.5%).
  "KXNBAGAME-26DEC08SACDEN-SAC": { yes_ask_dollars: "0.6200", no_ask_dollars: "0.3900" },
  "KXNBAGAME-26DEC08SACDEN-DEN": { yes_ask_dollars: "0.3900", no_ask_dollars: "0.6200" },
  "KXNBATOTAL-26DEC08SACDEN-225": { yes_ask_dollars: "0.5250", no_ask_dollars: "0.4800" },
  "KXNHLGAME-26DEC08BOSTOR-BOS": { yes_ask_dollars: "0.4500", no_ask_dollars: "0.5600" },
  "KXNHLGAME-26DEC08BOSTOR-TOR": { yes_ask_dollars: "0.5600", no_ask_dollars: "0.4500" },
};
/** The combo flow (lib/kalshiCombo.ts): leg -> event, collections for an event, and the signed POST that returns the combo market.
 *  The POST needs the three auth headers (any values; the e2e run sets a dummy KALSHI_PRIVATE_KEY, never a real one). */
function kalshiCombo(req: Request, rest: string[]) {
  if (req.method === "GET" && rest[0] === "markets" && rest[1]) return json({ market: { ticker: rest[1], event_ticker: `EV-${rest[1]}` } });
  if (req.method === "GET" && rest[0] === "multivariate_event_collections" && !rest[1]) {
    const ev = new URL(req.url).searchParams.get("associated_event_ticker") ?? "";
    return json({ multivariate_contracts: [{ collection_ticker: "KXMVE-E2E", size_min: 2, size_max: 6, associated_events: [{ ticker: ev, is_yes_only: false }, ...[1, 2, 3, 4, 5].map((i) => ({ ticker: `EV-${i}`, is_yes_only: false }))] }] });
  }
  if (req.method === "POST" && rest[0] === "multivariate_event_collections" && rest[1]) {
    if (!["KALSHI-ACCESS-KEY", "KALSHI-ACCESS-TIMESTAMP", "KALSHI-ACCESS-SIGNATURE"].every((h) => req.headers.get(h))) return json({ error: "unauthorized" }, 401);
    return json({ event_ticker: "KXMVE-E2E-EV", market_ticker: "KXMVE-E2E-COMBO", market: { yes_ask_dollars: "0.2735" } });
  }
  return null;
}
function kalshi(req: Request, rest: string[]) {
  const combo = kalshiCombo(req, rest);
  if (combo) return combo;
  if (req.method !== "GET" || rest[0] !== "markets") return json({ error: "unknown mock" }, 404);
  const want = (new URL(req.url).searchParams.get("tickers") ?? "").split(",").filter(Boolean);
  return json({ markets: want.flatMap((ticker) => (KALSHI_QUOTES[ticker] ? [{ ticker, status: "active", ...KALSHI_QUOTES[ticker] }] : [])) });
}

// ------------------------------------------------------------------ Supabase
/** How each user last signed in (the real GoTrue puts it in the access token's amr claim and keeps it across refreshes). */
const lastMethod = new Map<string, string>();
function session(user: User, method?: "password" | "otp") {
  if (method) lastMethod.set(user.id, method);
  const amr = [{ method: lastMethod.get(user.id) ?? "otp", timestamp: Math.floor(Date.now() / 1000) }];
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const access_token = `${b64u({ alg: "none", typ: "JWT" })}.${b64u({ sub: user.id, email: user.email, role: "authenticated", aud: "authenticated", exp, amr })}.mock`;
  const refresh_token = randomUUID();
  db().refresh.set(refresh_token, user.id);
  return { access_token, refresh_token, token_type: "bearer", expires_in: 3600, expires_at: exp, user: gotrueUser(user) };
}
const gotrueUser = (u: User) => ({
  id: u.id, aud: "authenticated", role: "authenticated", email: u.email, email_confirmed_at: u.confirmed ? u.created_at : null,
  app_metadata: { provider: "email", providers: ["email"] }, user_metadata: {}, identities: [], created_at: u.created_at, updated_at: u.created_at,
});
const byEmail = (email: string) => [...db().users.values()].find((u) => u.email === email);
/** The user for this address, created (confirmed) when missing: what a magic link or Google does. */
function signUp(email: string, confirmed = true): User {
  const found = byEmail(email);
  if (found) return found;
  const u: User = { id: randomUUID(), email, created_at: new Date().toISOString(), confirmed };
  db().users.set(u.id, u);
  table("profiles").push({ user_id: u.id, accepted_terms_at: null, onboarded_at: null, first_bets_at: null, created_at: u.created_at });   // handle_new_user()
  table("subscriptions").push({ user_id: u.id, tier: "free", stripe_customer_id: null, stripe_subscription_id: null, status: null, current_period_end: null, cancel_at_period_end: false, trialed_at: null });
  return u;
}
/** Bearer → "admin" (service role), a user id, or null (anon). */
function caller(req: Request): "admin" | string | null {
  const t = req.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
  if (t && t === process.env.SUPABASE_SERVICE_ROLE_KEY) return "admin";
  try {
    const sub = JSON.parse(Buffer.from(t.split(".")[1] ?? "", "base64url").toString()).sub as string;
    return db().users.has(sub) ? sub : null;
  } catch { return null; }
}

async function supabase(req: Request, path: string[]) {
  const url = new URL(req.url);
  const [area, ...p] = path;
  if (area === "_inbox") return json({ url: (url.searchParams.get("as") === "template" ? db().templateInbox : db().inbox).get(url.searchParams.get("email") ?? "") ?? null });
  if (area === "_reset") { g.__e2eMock = fresh(); return json({}); }
  // The database goes down for one signed-in account (by address, so specs running side by side never feel each other's): e2e-paid/db-down-says-so.spec.ts
  if (area === "_dbdown") { db().dbDown[url.searchParams.has("up") ? "delete" : "add"](url.searchParams.get("email") ?? ""); return json({}); }   // &up: it is back
  if (area === "auth") return gotrue(req, url, p.slice(1));   // auth/v1/...
  if (area === "rest") return p[1] === "rpc" ? rpc(req, p[2] ?? "") : rest(req, url, p[1]);   // rest/v1/<table> | rest/v1/rpc/<fn>
  return json({ error: "unknown" }, 404);
}

/** A stand-in outage, by address, so specs running side by side never feel each other's: "…+outage@…" gets the account service's 503
 *  wherever an email or a password is sent to it; "…+goesdown@…" signs in, and then every "who is this?" (auth/v1/user) gets 503. */
const outage = (email: unknown) => /\+outage@/.test(String(email ?? ""));
const goesDown = (email: unknown) => /\+goesdown@/.test(String(email ?? ""));
const serviceDown = () => json({ code: 503, msg: "Service Unavailable" }, 503);

async function gotrue(req: Request, url: URL, p: string[]) {
  const route = p.join("/");
  const body = req.method === "GET" || req.method === "DELETE" ? {} : await req.json().catch(() => ({}));
  if (outage(body.email) && (route === "otp" || route === "signup" || route === "recover" || route === "token")) return serviceDown();
  // Emails a PKCE link (GoTrue verifies it, then redirects to redirect_to?code=…).
  const mail = (email: string, kind: Code["kind"]) => {
    const code = randomUUID();
    db().codes.set(code, { email, kind });
    const to = new URL(url.searchParams.get("redirect_to") ?? `${url.origin}/auth/callback`);
    // The same email as the templates in supabase/templates/ send it (lib/email/templates.ts): the token goes to our own page and
    // works in any browser. Read with _inbox?email=…&as=template. The hash is good for a sign-in or a sign-up alike, as type=email is.
    const hash = randomUUID();
    db().codes.set(`hash:${hash}`, { email, kind });
    const back = to.toString();
    db().templateInbox.set(email, `${url.origin}/auth/callback?token_hash=${hash}&type=${kind === "recovery" ? "recovery" : "email"}&redirect_to=${back}`);
    to.searchParams.set("code", code);
    db().inbox.set(email, to.toString());
  };
  if (route === "otp") {
    mail(body.email, "magiclink");
    return json({});
  }
  // Email + password sign-up with "Confirm email" on: no session; a confirmation link goes to the inbox. An address
  // that already has a confirmed account gets the same answer and no email (GoTrue's anti-enumeration reply).
  if (route === "signup") {
    const email = String(body.email ?? "").toLowerCase();
    const found = byEmail(email);
    if (found?.confirmed) return json({ ...gotrueUser({ ...found, id: randomUUID() }), identities: [] });
    const u = found ?? signUp(email, false);
    u.password = String(body.password ?? "");
    mail(email, "signup");
    return json({ ...gotrueUser(u), identities: [{ id: u.id, provider: "email" }] });
  }
  if (route === "recover") {   // "forgot password": a link only for a real account, the same {} either way
    const email = String(body.email ?? "").toLowerCase();
    if (byEmail(email)) mail(email, "recovery");
    return json({});
  }
  if (route === "token") {
    const grant = url.searchParams.get("grant_type");
    if (grant === "pkce") {
      const c = db().codes.get(body.auth_code);
      if (!c) return json({ code: 400, error_code: "flow_state_not_found", msg: "invalid code" }, 400);
      db().codes.delete(body.auth_code);
      const u = signUp(c.email);
      u.confirmed = true;   // opening a sign-up (or any) email link confirms the address
      return json(session(u, "otp"));
    }
    if (grant === "password") {
      const u = byEmail(String(body.email ?? "").toLowerCase());
      if (!u || !u.password || u.password !== body.password) return json({ code: 400, error_code: "invalid_credentials", msg: "Invalid login credentials" }, 400);
      if (!u.confirmed) return json({ code: 400, error_code: "email_not_confirmed", msg: "Email not confirmed" }, 400);
      return json(session(u, "password"));
    }
    if (grant === "refresh_token") {
      const uid = db().refresh.get(body.refresh_token);
      const u = uid && db().users.get(uid);
      return u ? json(session(u)) : json({ code: 400, error_code: "refresh_token_not_found", msg: "invalid refresh token" }, 400);
    }
  }
  if (route === "user") {
    const who = caller(req);
    const u = who && who !== "admin" ? db().users.get(who) : undefined;
    if (u && req.method === "GET" && goesDown(u.email)) return serviceDown();
    // "…+hangs@…": signs in, and then "who is this?" is taken and never answered (until the caller gives up, or 60 s): e2e-paid/sign-in-check-ends.spec.ts
    if (u && req.method === "GET" && /\+hangs@/.test(u.email)) await new Promise<void>((r) => { req.signal.addEventListener("abort", () => r()); setTimeout(r, 60_000); });
    if (u && req.method === "PUT" && typeof body.password === "string") u.password = body.password;   // updateUser({ password })
    return u ? json(gotrueUser(u)) : json({ code: 401, error_code: "bad_jwt", msg: "invalid JWT" }, 401);
  }
  if (route === "logout") {   // "…+logoutdown@…": everything works but sign-out, which gets the account service's 503 (e2e-paid/signout-always-signs-out.spec.ts)
    const who = caller(req);
    const u = who && who !== "admin" ? db().users.get(who) : undefined;
    return u && /\+logoutdown@/.test(u.email) ? serviceDown() : new Response(null, { status: 204 });
  }
  if (route === "admin/generate_link") {   // admin "email a sign-in link": hashed token, then /auth/callback?token_hash=
    if (caller(req) !== "admin") return json({ msg: "forbidden" }, 403);
    const u = [...db().users.values()].find((x) => x.email === body.email);
    if (!u) return json({ code: 404, msg: "User not found" }, 404);
    const hashed_token = randomUUID();
    db().codes.set(`hash:${hashed_token}`, { email: u.email, kind: "magiclink" });
    return json({ ...gotrueUser(u), action_link: `${url.origin}/verify`, email_otp: "000000", hashed_token, redirect_to: "", verification_type: "magiclink" });
  }
  if (route === "verify" && body.token_hash) {   // token_hash links: magiclink, or a signup / recovery email template
    const c = db().codes.get(`hash:${body.token_hash}`);
    const kinds: Record<string, Code["kind"]> = { magiclink: "magiclink", email: "magiclink", signup: "signup", recovery: "recovery" };
    const fits = body.type === "email" ? c?.kind !== "recovery" : (kinds[String(body.type)] ?? "magiclink") === c?.kind;   // type=email: a sign-in or a sign-up
    if (!c || !fits) return json({ code: 403, error_code: "otp_expired", msg: "Token has expired or is invalid" }, 403);
    db().codes.delete(`hash:${body.token_hash}`);
    const u = signUp(c.email);
    u.confirmed = true;
    return json(session(u, "otp"));
  }
  if (p[0] === "admin" && p[1] === "users" && p[2]) {
    if (caller(req) !== "admin") return json({ msg: "forbidden" }, 403);
    const u = db().users.get(p[2]);
    if (!u) return json({ code: 404, msg: "User not found" }, 404);
    if (req.method === "DELETE") {
      db().users.delete(u.id);
      for (const [t, rows] of db().tables) db().tables.set(t, rows.filter((r) => r.user_id !== u.id));   // on delete cascade
      return json({});
    }
    return json(gotrueUser(u));
  }
  return json({ msg: `mock: ${req.method} ${route} not implemented` }, 404);
}

/** The PostgREST subset this app uses: eq / is.null filters, order, insert, update, upsert, delete, single. RLS = own rows. */
async function rest(req: Request, url: URL, name: string) {
  const who = caller(req);
  if (who && who !== "admin" && db().dbDown.has(db().users.get(who)?.email ?? "")) return json({ message: "mock: the database is down" }, 503);
  if (!who || (name === "stripe_events" && who !== "admin")) return json([], 200);
  const filters = [...url.searchParams].filter(([k]) => !["select", "order", "on_conflict", "limit", "offset", "columns"].includes(k));
  const match = (r: Row) =>
    (who === "admin" || r.user_id === who) &&
    filters.every(([k, v]) => (v === "is.null" ? r[k] == null : v.startsWith("eq.") ? String(r[k]) === v.slice(3) : true));
  const rows = table(name);
  const prefer = req.headers.get("prefer") ?? "";
  const single = (req.headers.get("accept") ?? "").includes("vnd.pgrst.object");
  const reply = (out: Row[], status = 200) => {
    if (single) return out.length === 1 ? json(out[0], status) : json({ code: "PGRST116", message: "not one row" }, 406);
    return prefer.includes("return=representation") || req.method === "GET" ? json(out, status) : new Response(null, { status: status === 200 ? 204 : status });
  };

  // HEAD with Prefer: count=exact is supabase-js `select(..., { count: "exact", head: true })` (the plan-quota fast path).
  if (req.method === "HEAD") return new Response(null, { status: 200, headers: { "content-range": `*/${rows.filter(match).length}` } });
  if (req.method === "GET") {
    let out = rows.filter(match);
    const order = url.searchParams.get("order");
    if (order) {
      const [col, dir] = order.split(",")[0]!.split(".");
      out = [...out].sort((a, b) => String(a[col] ?? "").localeCompare(String(b[col] ?? "")) * (dir === "desc" ? -1 : 1));
    }
    const from = Number(url.searchParams.get("offset") ?? 0);
    return reply(out.slice(from, from + Math.min(1000, Number(url.searchParams.get("limit") ?? 1000))));   // like PostgREST: at most 1,000 rows a read
  }
  if (req.method === "PATCH") {
    const patch = (await req.json().catch(() => null)) as Row | null;
    if (!patch) return json({ code: "PGRST102", message: "Empty or invalid json" }, 400);
    const hit = rows.filter(match);
    for (const r of hit) Object.assign(r, patch);
    return reply(hit);
  }
  if (req.method === "DELETE") {
    const hit = rows.filter(match);
    db().tables.set(name, rows.filter((r) => !hit.includes(r)));
    return reply(hit);
  }
  // POST: insert or upsert
  const body = (await req.json().catch(() => null)) as Row | Row[] | null;
  if (!body) return json({ code: "PGRST102", message: "Empty or invalid json" }, 400);
  const conflict = url.searchParams.get("on_conflict")?.split(",");
  const out: Row[] = [];
  for (const raw of Array.isArray(body) ? body : [body]) {
    const row: Row = { ...raw };
    if (who !== "admin") {
      if (row.user_id && row.user_id !== who) return json({ code: "42501", message: "row-level security" }, 403);
      row.user_id = who;
    }
    const existing = conflict && rows.find((r) => conflict.every((c) => r[c] === row[c]));
    if (existing) {
      if (prefer.includes("ignore-duplicates")) continue;
      if (prefer.includes("merge-duplicates")) { Object.assign(existing, row); out.push(existing); continue; }
      return json({ code: "23505", message: "duplicate key" }, 409);
    }
    if (row.id && rows.some((r) => r.id === row.id)) return json({ code: "23505", message: "duplicate key" }, 409);   // the primary key
    // the times the real database fills in itself. Without an alert's, two alerts broke every page here: the bell sorts by it (Dec 29)
    const now = new Date().toISOString();
    const r = { id: randomUUID(), created_at: now, ...(name === "alert_events" ? { fired_at: now } : {}), ...row };
    rows.push(r);
    out.push(r);
  }
  return reply(out, 201);
}

/** The admin SQL functions (supabase/migrations/20261118000000_admin.sql), service role only, over the mock tables. */
async function rpc(req: Request, fn: string) {
  if (caller(req) !== "admin") return json({ code: "42501", message: "permission denied" }, 403);
  const a = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const subs = table("subscriptions");
  const sub = (id: string): Row => subs.find((s) => s.user_id === id) ?? {};
  const users = [...db().users.values()].sort((x, y) => y.created_at.localeCompare(x.created_at));
  const tierOf = (s: Row) => (s.comp_tier && (!s.comp_expires_at || Date.parse(String(s.comp_expires_at)) > Date.now()) ? String(s.comp_tier) : String(s.tier ?? "free"));
  if (fn === "admin_overview") {
    const day = (d: Date) => d.toISOString().slice(0, 10);
    const today = Date.now();
    const signups = Array.from({ length: 30 }, (_, i) => {
      const d = day(new Date(today - (29 - i) * 86_400_000));
      return { day: d, n: users.filter((u) => u.created_at.slice(0, 10) === d).length };
    });
    const count = (f: (s: Row) => boolean) => subs.filter(f).length;
    const paying = (t: string) => count((s) => s.tier === t && ["active", "past_due"].includes(String(s.status)) && !!s.stripe_subscription_id);
    const active = new Set(db().refresh.values()).size;
    return json({
      users_total: users.length,
      tiers: { free: count((s) => tierOf(s) === "free"), pro: count((s) => tierOf(s) === "pro"), premium: count((s) => tierOf(s) === "premium"),
        trialing: count((s) => s.status === "trialing"), comped: count((s) => !!s.comp_tier) },
      paying: { pro: paying("pro"), premium: paying("premium") },
      canceled_this_month: count((s) => s.status === "canceled"), trials_started: count((s) => !!s.trialed_at),
      trials_converted: count((s) => !!s.trialed_at && s.status === "active"),
      active_24h: active, active_7d: active, alerts_24h: table("alert_events").length, paper_orders: 0, signups,
    });
  }
  if (fn === "admin_activation") {   // 20261119000500_first_bets_visit.sql
    const day = (d: Date) => d.toISOString().slice(0, 10);
    const profiles = table("profiles");
    const week = Date.now() - 7 * 86_400_000;
    const days = Array.from({ length: 30 }, (_, i) => {
      const d = day(new Date(Date.now() - (29 - i) * 86_400_000));
      return { day: d, signups: users.filter((u) => u.created_at.slice(0, 10) === d).length,
        first_bets: profiles.filter((p) => String(p.first_bets_at ?? "").slice(0, 10) === d).length };
    });
    return json({ days, signups_7d: users.filter((u) => Date.parse(u.created_at) > week).length,
      first_bets_7d: profiles.filter((p) => p.first_bets_at && Date.parse(String(p.first_bets_at)) > week).length,
      first_bets_total: profiles.filter((p) => p.first_bets_at).length });
  }
  if (fn === "admin_metrics") {   // supabase/migrations/20261122000300_admin_metrics.sql over the mock tables
    const dayStart = Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate());
    const events = table("stripe_events");
    const at = (e: Row) => Date.parse(String(e.processed_at ?? e.created_at));
    const withAmount = events.filter((e) => e.amount_cents != null);
    const since = withAmount.length ? new Date(Math.min(...withAmount.map(at))).toISOString().slice(0, 10) : null;
    const days = Array.from({ length: 30 }, (_, i) => {
      const from = dayStart - (29 - i) * 86_400_000, to = from + 86_400_000;
      const inDay = (t: unknown) => t != null && Date.parse(String(t)) >= from && Date.parse(String(t)) < to;
      const ev = (type: string) => events.filter((e) => e.type === type && at(e) >= from && at(e) < to);
      const day = new Date(from).toISOString().slice(0, 10);
      return { day, signups: users.filter((u) => inDay(u.created_at)).length, trials: subs.filter((s) => inDay(s.trialed_at)).length,
        payments: ev("invoice.paid").filter((e) => (e.amount_cents == null ? 1 : Number(e.amount_cents)) > 0).length,
        revenue_cents: since === null || day < since ? null : ev("invoice.paid").reduce((n, e) => n + Number(e.amount_cents ?? 0), 0),
        churned: ev("customer.subscription.deleted").length, invites_sent: 0, invites_verified: 0 };
    });
    const paying = (t: string) => subs.filter((s) => s.tier === t && ["active", "past_due"].includes(String(s.status)) && !!s.stripe_subscription_id).length;
    return json({ days, revenue_since: since, paying: { pro: paying("pro"), premium: paying("premium") },
      mrr_cents: paying("pro") * Number(a.pro_cents ?? 0) + paying("premium") * Number(a.premium_cents ?? 0) });
  }
  if (fn === "admin_mrr") {   // supabase/migrations/20261127000000_subscription_interval.sql over the mock tables
    const live = subs.filter((s) => ["pro", "premium"].includes(String(s.tier)) && ["active", "past_due"].includes(String(s.status)) && !!s.stripe_subscription_id);
    const n = (k: string) => Number(a[k] ?? 0);
    const cents = live.reduce((t, s) => t + (s.billing_interval === "year" ? n(`${s.tier}_year_cents`) / 12 : n(`${s.tier}_month_cents`)), 0);
    return json({ mrr_cents: Math.round(cents), paying: { pro: live.filter((s) => s.tier === "pro").length, premium: live.filter((s) => s.tier === "premium").length },
      yearly: live.filter((s) => s.billing_interval === "year").length, unknown_interval: live.filter((s) => !s.billing_interval).length });
  }
  if (fn === "admin_users") {
    const q = String(a.q ?? "").toLowerCase();
    const hit = users.filter((u) => u.email.toLowerCase().includes(q));
    const off = Number(a.off ?? 0), lim = Number(a.lim ?? 50);
    return json(hit.slice(off, off + lim).map((u) => {
      const s = sub(u.id);
      return { id: u.id, email: u.email, created_at: u.created_at, last_sign_in_at: u.created_at, tier: s.tier ?? "free", status: s.status ?? null,
        comp_tier: s.comp_tier ?? null, comp_expires_at: s.comp_expires_at ?? null, total: hit.length };
    }));
  }
  if (fn === "admin_user_detail") {
    const u = db().users.get(String(a.uid));
    if (!u) return json(null);
    const p = table("profiles").find((r) => r.user_id === u.id) ?? {};
    const n = (t: string) => table(t).filter((r) => r.user_id === u.id).length;
    return json({ ...sub(u.id), id: u.id, email: u.email, email_confirmed_at: u.created_at, created_at: u.created_at, last_sign_in_at: u.created_at,
      last_seen_at: u.created_at, sessions: [...db().refresh.values()].filter((x) => x === u.id).length,
      onboarded_at: p.onboarded_at ?? null, accepted_terms_at: p.accepted_terms_at ?? null,
      counts: Object.fromEntries(["presets", "dashboards", "watchlist", "alert_rules", "alert_events", "journal"].map((t) => [t, n(t)])) });
  }
  if (fn === "admin_revoke_sessions") {
    let n = 0;
    for (const [t, id] of db().refresh) if (id === a.uid) { db().refresh.delete(t); n++; }
    return json(n);
  }
  if (fn === "grant_invite_reward") {   // F13: the SQL function in 20261122000200_invites.sql, for the simple cases the e2e needs
    const id = String(a.p_inviter);
    const n = table("invites").filter((r) => r.inviter_id === id && r.status === "verified").length;
    const rewards = table("invite_rewards");
    if (n < 5) return json({ granted: false, reason: "below_threshold", verified: n });
    if (rewards.some((r) => r.inviter_id === id)) return json({ granted: false, reason: "already_rewarded", verified: n });
    const s = sub(id);
    const live = !!s.comp_tier && (!s.comp_expires_at || Date.parse(String(s.comp_expires_at)) > Date.now());
    const end = new Date((live ? Date.parse(String(s.comp_expires_at)) : Date.now()) + 30 * 86_400_000).toISOString();
    rewards.push({ inviter_id: id, outcome: "granted", comp_until: end });
    Object.assign(s, { comp_tier: "premium", comp_expires_at: end });
    return json({ granted: true, comp_until: end, verified: n });
  }
  if (fn === "admin_campaign_links") {   // T-adm1: 20261201000000_campaign_links.sql over the mock tables
    const today = Date.parse(String(a.p_today));
    const scans = table("campaign_scans"), signups = table("campaign_signups");
    const counts = (rows: Row[], id: unknown) => {
      const mine = rows.filter((r) => r.link_id === id);
      return [mine.filter((r) => Date.parse(String(r.created_at)) >= today).length, mine.length];
    };
    const links = [...table("campaign_links")].sort((x, y) =>
      Number(x.archived_at != null) - Number(y.archived_at != null) || String(y.created_at).localeCompare(String(x.created_at)));
    return json(links.map((l) => {
      const [scans_today, scans_total] = counts(scans, l.id), [signups_today, signups_total] = counts(signups, l.id);
      return { id: l.id, slug: l.slug, name: l.name, created_at: l.created_at, archived_at: l.archived_at ?? null, scans_today, scans_total, signups_today, signups_total };
    }));
  }
  return json({ message: `mock: rpc ${fn} not implemented` }, 404);
}

// ------------------------------------------------------------------ Stripe
const form = async (req: Request) => Object.fromEntries(new URLSearchParams(await req.text()));
const now = () => Math.floor(Date.now() / 1000);

async function stripe(req: Request, path: string[]) {
  const url = new URL(req.url);
  const s = db().stripe;
  const route = path.join("/");
  if (route === "v1/checkout/sessions" && req.method === "POST") {
    // as Stripe: a repeated Idempotency-Key is answered with the first answer, word for word (even if that page was closed since)
    const key = req.headers.get("idempotency-key");
    const replay = key ? s.replays.get(key) : undefined;
    if (replay) return json(replay);
    const f = await form(req);
    const id = `cs_test_${randomUUID().slice(0, 8)}`;
    const session = {
      id, object: "checkout.session", mode: "subscription", status: "open", created: now(), client_reference_id: f.client_reference_id,
      customer: f.customer ?? `cus_${randomUUID().slice(0, 8)}`, price: f["line_items[0][price]"],
      user_id: f["subscription_data[metadata][user_id]"], trial: !!f["subscription_data[trial_period_days]"],
      success_url: f.success_url, url: `${url.origin}/e2e-mock/stripe/pay/${id}`,
    };
    s.sessions.set(id, session);
    if (key) s.replays.set(key, { ...session });
    return json(session);
  }
  if (route === "v1/checkout/sessions" && req.method === "GET") {   // sessions.list({ status, customer | created })
    const q = url.searchParams;
    const data = [...s.sessions.values()].filter((x) => (!q.get("status") || x.status === q.get("status")) && (!q.get("customer") || x.customer === q.get("customer"))
      && (!q.get("created[gte]") || Number(x.created) >= Number(q.get("created[gte]"))));
    return json({ object: "list", has_more: false, url: "/v1/checkout/sessions", data });
  }
  if (path[0] === "v1" && path[1] === "checkout" && path[2] === "sessions" && path[3] && !path[4] && req.method === "GET") {   // sessions.retrieve(id)
    const cs = s.sessions.get(path[3]);
    return cs ? json(cs) : json({ error: { type: "invalid_request_error", code: "resource_missing", message: "No such checkout.session" } }, 404);
  }
  if (path[0] === "v1" && path[1] === "checkout" && path[2] === "sessions" && path[3] && path[4] === "expire" && req.method === "POST") {
    const cs = s.sessions.get(path[3]);
    if (!cs) return json({ error: { type: "invalid_request_error", code: "resource_missing", message: "No such checkout.session" } }, 404);
    if (cs.status !== "open") return json({ error: { type: "invalid_request_error", message: "Only Checkout Sessions with a status in [\"open\"] can be expired." } }, 400);
    cs.status = "expired";
    return json(cs);
  }
  if (route === "v1/billing_portal/sessions" && req.method === "POST") return json({ id: "bps_test", object: "billing_portal.session", url: `${url.origin}/account` });
  if (route === "v1/subscriptions" && req.method === "GET") {   // subscriptions.list({ customer }) (T-247)
    const customer = url.searchParams.get("customer");
    return json({ object: "list", has_more: false, url: "/v1/subscriptions", data: [...s.subs.values()].filter((x) => x.customer === customer) });
  }
  if (path[0] === "v1" && path[1] === "subscriptions" && path[2]) {
    const sub = s.subs.get(path[2]);
    if (!sub) return json({ error: { type: "invalid_request_error", code: "resource_missing", message: "No such subscription" } }, 404);
    if (req.method === "DELETE") Object.assign(sub, { status: "canceled", canceled_at: now() });
    return json(sub);
  }
  // The hosted checkout page: "pays", sends the signed webhooks Stripe would, then returns to success_url.
  if (path[0] === "pay" && path[1]) {
    const cs = s.sessions.get(path[1]);
    if (!cs) return json({ error: "no session" }, 404);
    // as Stripe's own page: one that was closed, or already paid, takes no payment
    if (cs.status !== "open") return new Response("This checkout page has expired. Go back to Kismet and start again.", { status: 410, headers: { "content-type": "text/plain" } });
    cs.status = "complete";
    const sub = {
      id: `sub_${randomUUID().slice(0, 8)}`, object: "subscription", customer: cs.customer, status: cs.trial ? "trialing" : "active",
      metadata: { user_id: cs.user_id }, cancel_at_period_end: false, trial_start: cs.trial ? now() : null,
      items: { object: "list", data: [{ id: "si_test", object: "subscription_item", current_period_end: now() + 7 * 86400, price: { id: cs.price, object: "price", unit_amount: null, metadata: {} } }] },
    };
    s.subs.set(sub.id, sub);
    cs.subscription = sub.id;   // as Stripe: a paid page names the subscription it started
    for (const [type, object] of [["checkout.session.completed", { ...cs, subscription: sub.id }], ["customer.subscription.created", sub]] as const) {
      const payload = JSON.stringify({ id: `evt_${randomUUID().slice(0, 8)}`, object: "event", type, created: now(), data: { object } });
      const header = Stripe.webhooks.generateTestHeaderString({ payload, secret: process.env.STRIPE_WEBHOOK_SECRET ?? "" });
      const res = await fetch(`${url.origin}/api/stripe/webhook`, { method: "POST", body: payload, headers: { "stripe-signature": header, "content-type": "application/json" } });
      if (!res.ok) return json({ error: `webhook ${type} → ${res.status}` }, 502);
    }
    return Response.redirect(String(cs.success_url), 303);
  }
  return json({ error: { type: "invalid_request_error", message: `mock: ${req.method} ${route} not implemented` } }, 404);
}


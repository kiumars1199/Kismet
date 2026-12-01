// T-adm1: the campaign links migration in PGlite (same harness as test/rls.test.ts and test/invites-sql.test.ts).
// Clients (anon, signed-in users, OAuth apps) can't read or write any of the three tables; only the service role can.
// admin_campaign_links() counts scans and sign-ups per link, today (from the instant the app passes) and all time,
// and is service-role only. The same RLS checks for a real database: supabase/tests/campaigns.test.sql.
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

const MIG = path.resolve(__dirname, "../../../supabase/migrations");
const uid = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const P = "00000000-0000-4000-8000-0000000000c1", M = "00000000-0000-4000-8000-0000000000c2", OLD = "00000000-0000-4000-8000-0000000000c3";

const AUTH_STUB = `
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create schema auth;
create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz,
  created_at timestamptz default now(), last_sign_in_at timestamptz);
create table auth.sessions (id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade, created_at timestamptz default now(),
  updated_at timestamptz, refreshed_at timestamp, oauth_client_id uuid);
create function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create function auth.jwt() returns jsonb language sql stable as
  $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
grant usage on schema auth to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;
grant execute on function auth.jwt() to anon, authenticated, service_role;
`;
const GRANTS = `
grant usage on schema public to anon, authenticated, service_role;
grant all on all tables in schema public to anon, authenticated, service_role;
grant all on all sequences in schema public to anon, authenticated, service_role;
`;

let db: PGlite;
async function as<T>(role: "anon" | "authenticated", sub: string | null, sql: string) {
  await db.exec(`set role ${role}; select set_config('request.jwt.claim.sub', '${sub ?? ""}', false);`);
  try { return (await db.query<T>(sql)).rows; } finally { await db.exec("reset role;"); }
}

interface Stats { id: string; slug: string; name: string; archived_at: string | null; scans_today: number; scans_total: number; signups_today: number; signups_total: number }
const stats = async (today: string) => (await db.query<{ r: Stats[] }>(`select public.admin_campaign_links('${today}') as r`)).rows[0]!.r;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(AUTH_STUB);
  for (const f of readdirSync(MIG).filter((f) => f.endsWith(".sql")).sort()) await db.exec(readFileSync(path.join(MIG, f), "utf8"));
  await db.exec(GRANTS);
  for (let i = 1; i <= 6; i++) await db.exec(`insert into auth.users (id, email) values ('${uid(i)}', 'u${i}@x.test')`);
  await db.exec(`
    insert into campaign_links (id, slug, name, created_by, created_at) values
      ('${P}', 'purdue', 'Purdue dorms', '${uid(1)}', '2026-11-20T00:00:00Z'),
      ('${M}', 'marc', 'Marc · Indiana', '${uid(1)}', '2026-11-25T00:00:00Z');
    insert into campaign_links (id, slug, name, created_at, archived_at) values ('${OLD}', 'old-flyer', 'Old flyer', '2026-11-01T00:00:00Z', '2026-11-10T00:00:00Z');
    insert into campaign_scans (link_id, created_at) values
      ('${P}', '2026-11-30T04:59:59Z'), ('${P}', '2026-11-30T05:00:00Z'), ('${P}', '2026-11-30T20:00:00Z'), ('${M}', '2026-11-29T00:00:00Z');
    insert into campaign_signups (user_id, link_id, created_at) values
      ('${uid(2)}', '${P}', '2026-11-29T12:00:00Z'), ('${uid(3)}', '${P}', '2026-11-30T06:00:00Z'), ('${uid(4)}', '${OLD}', '2026-11-05T00:00:00Z');
  `);
}, 60_000);

describe("campaign tables: RLS", () => {
  it("RLS is on, with the restrictive OAuth-client policy", async () => {
    for (const t of ["campaign_links", "campaign_scans", "campaign_signups"]) {
      expect((await db.query<{ r: boolean }>(`select rowsecurity as r from pg_tables where tablename = '${t}'`)).rows, t).toEqual([{ r: true }]);
      expect((await db.query(`select 1 from pg_policies where tablename = '${t}' and policyname = 'no oauth clients' and permissive = 'RESTRICTIVE'`)).rows, t).toHaveLength(1);
    }
  });
  it("anon and signed-in users (even the one attributed) read nothing and can't write", async () => {
    for (const [role, sub] of [["anon", null], ["authenticated", uid(1)], ["authenticated", uid(2)]] as const) {
      for (const t of ["campaign_links", "campaign_scans", "campaign_signups"]) expect(await as(role, sub, `select * from ${t}`), `${role} ${sub} ${t}`).toEqual([]);
      await expect(as(role, sub, `insert into campaign_links (slug, name) values ('evil', 'x')`)).rejects.toThrow(/row-level security/);
      await expect(as(role, sub, `insert into campaign_scans (link_id) values ('${P}')`)).rejects.toThrow(/row-level security/);
      await expect(as(role, sub, `insert into campaign_signups (user_id, link_id) values ('${uid(6)}', '${P}')`)).rejects.toThrow(/row-level security/);
      await as(role, sub, "update campaign_links set archived_at = now()");
      await as(role, sub, "delete from campaign_signups");
    }
    expect((await db.query("select 1 from campaign_links where archived_at is null")).rows).toHaveLength(2);
    expect((await db.query("select 1 from campaign_signups")).rows).toHaveLength(3);
  });
  it("admin_campaign_links() is service role only", async () => {
    for (const [role, sub] of [["anon", null], ["authenticated", uid(1)]] as const)
      await expect(as(role, sub, `select public.admin_campaign_links(now())`)).rejects.toThrow(/permission denied/);
  });
});

describe("campaign tables: rules", () => {
  it("slugs: lowercase letters, digits and inner hyphens, 2-32 long, unique forever (archived too)", async () => {
    for (const bad of ["A", "Purdue", "-x", "x-", "a--b", "a_b", "x".repeat(33), "a"])
      await expect(db.exec(`insert into campaign_links (slug, name) values ('${bad}', 'n')`), bad).rejects.toThrow(/check constraint/);
    await expect(db.exec(`insert into campaign_links (slug, name) values ('old-flyer', 'again')`)).rejects.toThrow(/duplicate key/);
    await expect(db.exec(`insert into campaign_links (slug, name) values ('ok-name', '')`)).rejects.toThrow(/check constraint/);
  });
  it("one attribution per user (first touch)", async () => {
    await expect(db.exec(`insert into campaign_signups (user_id, link_id) values ('${uid(2)}', '${M}')`)).rejects.toThrow(/duplicate key/);
  });
  it("deleting an account deletes its attribution; the link's other counts stay", async () => {
    await db.exec(`insert into auth.users (id, email) values ('${uid(9)}', 'gone@x.test'); insert into campaign_signups (user_id, link_id) values ('${uid(9)}', '${M}')`);
    await db.exec(`delete from auth.users where id = '${uid(9)}'`);
    expect((await db.query(`select 1 from campaign_signups where user_id = '${uid(9)}'`)).rows).toHaveLength(0);
  });
});

describe("admin_campaign_links()", () => {
  it("counts per link: today from the given instant, and all time; live links first, newest first", async () => {
    const rows = await stats("2026-11-30T05:00:00Z");   // midnight Nov 30 in Indianapolis
    expect(rows.map((r) => r.slug)).toEqual(["marc", "purdue", "old-flyer"]);
    const by = Object.fromEntries(rows.map((r) => [r.slug, r]));
    expect(by.purdue).toMatchObject({ name: "Purdue dorms", archived_at: null, scans_today: 2, scans_total: 3, signups_today: 1, signups_total: 2 });
    expect(by.marc).toMatchObject({ scans_today: 0, scans_total: 1, signups_today: 0, signups_total: 0 });
    expect(by["old-flyer"]).toMatchObject({ scans_total: 0, signups_total: 1 });
    expect(by["old-flyer"]!.archived_at).not.toBeNull();
  });
  it("an empty table gives []", async () => {
    const empty = new PGlite();
    await empty.exec(AUTH_STUB);
    for (const f of readdirSync(MIG).filter((f) => f.endsWith(".sql")).sort()) await empty.exec(readFileSync(path.join(MIG, f), "utf8"));
    expect((await empty.query<{ r: unknown }>("select public.admin_campaign_links(now()) as r")).rows[0]!.r).toEqual([]);
    await empty.close();
  }, 60_000);
});

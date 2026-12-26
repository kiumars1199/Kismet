// Minimal in-memory stand-in for the supabase-js query builder: just the calls the cron jobs make.
type R = Record<string, unknown>;

export function fakeSupabase(tables: Record<string, R[]>, emails: Record<string, string> = {}) {
  let seq = 1;
  const from = (t: string) => {
    const rows = (tables[t] ??= []);
    const where: ((r: R) => boolean)[] = [];
    let op: "select" | "insert" | "update" | "delete" | "upsert" = "select";
    let conflict = "";
    let body: R = {};
    let single = false;
    let sort: ((a: R, b: R) => number) | null = null;
    let slice: [number, number] = [0, 1000];   // like PostgREST: at most 1,000 rows a read
    const run = () => {
      const hit = rows.filter((r) => where.every((f) => f(r)));
      if (op === "insert") {
        if (t === "alert_events" && rows.some((r) => r.dedupe_key === body.dedupe_key))
          return { data: null, error: { code: "23505", message: "duplicate key" } };
        const row = { id: String(seq++), fired_at: new Date().toISOString(), ...body };
        rows.push(row);
        return { data: single ? row : [row], error: null };
      }
      if (op === "upsert") {
        const old = rows.find((r) => r[conflict] === body[conflict]);
        if (old) Object.assign(old, body); else rows.push({ id: String(seq++), ...body });
        return { data: null, error: null };
      }
      if (op === "delete") { for (const r of hit) rows.splice(rows.indexOf(r), 1); return { data: null, error: null }; }
      if (op === "update") { hit.forEach((r) => Object.assign(r, body)); return { data: null, error: null }; }
      if (sort) hit.sort(sort);
      return { data: hit.slice(...slice).map((r) => ({ ...r })), error: null, count: hit.length };
    };
    const b = {
      select: () => b, limit: () => b,
      order: (k: string, o?: { ascending?: boolean }) => { sort ??= (x, y) => String(x[k] ?? "").localeCompare(String(y[k] ?? "")) * (o?.ascending === false ? -1 : 1); return b; },
      range: (a: number, z: number) => { slice = [a, z + 1]; return b; },
      gte: (k: string, v: string) => { where.push((r) => String(r[k] ?? "") >= v); return b; },
      gt: (k: string, v: string) => { where.push((r) => String(r[k] ?? "") > v); return b; },
      lte: (k: string, v: string) => { where.push((r) => r[k] != null && String(r[k]) <= v); return b; },
      single: () => { single = true; return b; },
      eq: (k: string, v: unknown) => { where.push((r) => r[k] === v); return b; },
      in: (k: string, vs: unknown[]) => { where.push((r) => vs.includes(r[k])); return b; },
      is: (k: string, v: null) => { where.push((r) => (r[k] ?? null) === v); return b; },
      or: (s: string) => { where.push((r) => s.split(",").some((c) => {
        const like = /^(\w+)\.not\.like\.(.+)\*$/.exec(c);
        return like ? !String(r[like[1]!]).startsWith(like[2]!) : r[c.split(".")[0]!] == null;
      })); return b; },
      insert: (row: R) => { op = "insert"; body = row; return b; },
      update: (p: R) => { op = "update"; body = p; return b; },
      delete: () => { op = "delete"; return b; },
      upsert: (row: R, o?: { onConflict?: string }) => { op = "upsert"; body = row; conflict = o?.onConflict ?? "id"; return b; },
      then: (ok: (v: unknown) => unknown, bad?: (e: unknown) => unknown) => Promise.resolve(run()).then(ok, bad),
    };
    return b;
  };
  const auth = { admin: { getUserById: async (id: string) => ({ data: { user: emails[id] ? { id, email: emails[id] } : null }, error: null }) } };
  return { from, auth, tables };
}

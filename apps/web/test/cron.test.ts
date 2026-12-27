import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cronAuthorized } from "@/lib/cron";
import { GET as alertsGet, POST as alertsPost } from "@/app/api/alerts/run/route";
import { GET as soonGet } from "@/app/api/alerts/run/soon/route";
import { GET as settleGet } from "@/app/api/settle/run/route";
import { GET as lifecycleGet } from "@/app/api/lifecycle/run/route";
import { GET as warmGet } from "@/app/api/warm/route";

const req = (auth?: string) => new Request("http://test/api/alerts/run", { headers: auth ? { authorization: auth } : {} });

afterEach(() => vi.unstubAllEnvs());

describe("cron auth", () => {
  it("accepts only the exact bearer secret", () => {
    expect(cronAuthorized(req("Bearer s3cret"), "s3cret")).toBe(true);
    expect(cronAuthorized(req("Bearer s3cre"), "s3cret")).toBe(false);
    expect(cronAuthorized(req("s3cret"), "s3cret")).toBe(false);
    expect(cronAuthorized(req(), "s3cret")).toBe(false);
  });

  it("refuses everything when CRON_SECRET is unset", () => {
    expect(cronAuthorized(req("Bearer "), "")).toBe(false);
    expect(cronAuthorized(req("Bearer undefined"), undefined)).toBe(false);
  });

  it("cron routes answer 401 without the secret and 200 with it", async () => {
    vi.stubEnv("CRON_SECRET", "s3cret");
    for (const h of [alertsGet, alertsPost, soonGet, settleGet, lifecycleGet]) {
      expect((await h(req())).status).toBe(401);
      expect((await h(req("Bearer nope"))).status).toBe(401);
      expect((await h(req("Bearer s3cret"))).status).toBe(200);
    }
  });

  it("vercel.json schedules every cron route", () => {
    const v = JSON.parse(readFileSync("vercel.json", "utf8"));
    expect(v.crons.map((c: { path: string }) => c.path).sort()).toEqual(["/api/alerts/run", "/api/alerts/run/soon", "/api/digest/run", "/api/lifecycle/run", "/api/settle/run", "/api/warm"]);
    expect(v.crons.find((c: { path: string }) => c.path === "/api/alerts/run").schedule).toBe("0 13 * * *");
    expect(v.crons.find((c: { path: string }) => c.path === "/api/alerts/run/soon").schedule).toBe("*/10 * * * *");   // the Alerts page says "about every 10 minutes"
  });
});

describe("/api/warm keeps the front page's prices fresh", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("opens the front page, a shared link and the bets, then the status page; without the secret it opens nothing; one failing doesn't stop the others", async () => {
    vi.stubEnv("CRON_SECRET", "s3cret");
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://kismet.test");
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const get = vi.fn(async (u: string) => { if (u.endsWith("/event/0")) throw new TypeError("down"); return new Response("ok", { headers: { "x-vercel-cache": "STALE" } }); });
    vi.stubGlobal("fetch", get);
    expect((await warmGet(req())).status).toBe(401);
    expect(get).not.toHaveBeenCalled();
    const { opened } = await (await warmGet(req("Bearer s3cret"))).json();
    expect(get.mock.calls.map((c) => c[0])).toEqual(["https://kismet.test/", "https://kismet.test/event/0", "https://kismet.test/api/meta", "https://kismet.test/status"]);
    expect(opened).toMatchObject([{ path: "/", status: 200, cache: "STALE" }, { path: "/event/0", status: null }, { path: "/api/meta", status: 200 }, { path: "/status", status: 200 }]);
    vi.restoreAllMocks();
  });
  it("runs every 2 minutes", () => {
    const v = JSON.parse(readFileSync("vercel.json", "utf8"));
    expect(v.crons.find((c: { path: string }) => c.path === "/api/warm").schedule).toBe("*/2 * * * *");
  });
});

describe("F16: big-trade alerts run after every scan (refresh.yml)", () => {
  const yml = readFileSync("../../.github/workflows/refresh.yml", "utf8");
  const step = yml.slice(yml.indexOf("- name: Run big-trade alerts"));
  it("POSTs /api/alerts/run?kind=bigtrade with the cron secret after the upload, and never fails the refresh", () => {
    expect(yml.indexOf("- name: Run big-trade alerts")).toBeGreaterThan(yml.indexOf("- name: Upload outputs to the Supabase bucket"));
    const body = step.slice(0, step.indexOf("\n      - name:", 10) > 0 ? step.indexOf("\n      - name:", 10) : undefined);
    expect(body).toMatch(/continue-on-error: true/);
    expect(body).toMatch(/secrets\.CRON_SECRET/);
    expect(body).toMatch(/-X POST/);
    expect(body).toMatch(/Authorization: Bearer \$CRON_SECRET/);
    expect(body).toMatch(/\/api\/alerts\/run\?kind=bigtrade/);
  });
  it("an unknown kind is a 400, not a full run", async () => {
    vi.stubEnv("CRON_SECRET", "s3cret");
    const r = await alertsPost(new Request("http://test/api/alerts/run?kind=nope", { method: "POST", headers: { authorization: "Bearer s3cret" } }));
    expect(r.status).toBe(400);
  });
});

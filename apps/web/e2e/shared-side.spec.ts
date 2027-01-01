// A shared bet's preview (Dec 31): the link names a side, so the title, the numbers and the picture are that side's, not only the game's.
import { expect, test } from "@playwright/test";

const meta = (html: string, p: string) => new RegExp(`<meta property="${p}" content="([^"]*)"`).exec(html)?.[1] ?? "";

test("the preview of a bet's link is about the side in the link", async ({ request }) => {
  const list = await (await request.get("/api/markets?scope=all&limit=50")).json() as { rows: { market: { id: string; question: string } }[] };
  const all = list.rows.map((r) => r.market);
  const m = all.find((r) => /^[^:]+ vs\.? [^:]+$/.test(r.question)) ?? all[0]!;
  const [a, b] = await Promise.all([0, 1].map(async (s) => (await request.get(`/m/${m.id}?side=${s}`)).text()));
  expect(meta(a!, "og:image"), m.id).toContain(`/api/og/bet/${m.id}`);
  expect(meta(a!, "og:title")).not.toBe(meta(b!, "og:title"));
  expect(meta(a!, "og:image")).toContain("side=0");
  expect(meta(b!, "og:image")).toContain("side=1");
  const [pa, pb] = await Promise.all([0, 1].map(async (s) => (await request.get(`/api/og/bet/${m.id}?side=${s}`)).body()));
  expect(pa!.equals(pb!)).toBe(false);
});

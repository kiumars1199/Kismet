import { expect, it } from "vitest";
import { together } from "@/lib/together";

const wait = () => new Promise((r) => setTimeout(r, 1));

it("saves in groups, never more than `size` at once", async () => {
  let open = 0, most = 0; const done: number[] = [];
  await together(Array.from({ length: 25 }, (_, i) => i), 10, async (i) => { most = Math.max(most, ++open); await wait(); open--; done.push(i); });
  expect([most, done.length]).toEqual([10, 25]);
});

it("a failure: the rest of its group still finishes, later groups aren't sent, and the error comes out", async () => {
  const done: number[] = [];
  await expect(together([0, 1, 2, 3, 4], 3, async (i) => { await wait(); if (i === 0) throw new Error("offline"); done.push(i); })).rejects.toThrow("offline");
  expect(done).toEqual([1, 2]);
});

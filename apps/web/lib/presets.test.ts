// @vitest-environment jsdom
import { expect, it } from "vitest";
import { getStore } from "@/lib/data/store";
import { apply } from "@/lib/filters/apply";
import { defaultState } from "@/lib/filters/state";
import { parse } from "@/lib/filters/url";
import { getRepo } from "@/lib/repo";
import { TAXONOMY } from "@/lib/taxonomy";
import { BUILTIN_PRESETS, SHARE_KEY, presetState, sameView, savePresetFromState, shareLink } from "./presets";

const get = (id: string) => presetState(BUILTIN_PRESETS.find((p) => p.id === id)!.patch);

it("built-ins use real taxonomy ids and parse", () => {
  for (const p of BUILTIN_PRESETS) for (const t of p.patch.topics ?? []) expect(TAXONOMY[t]).toBeDefined();
  expect(new Set(BUILTIN_PRESETS.map((p) => p.name)).size).toBe(BUILTIN_PRESETS.length);
});

it("every built-in is a question about the bets, never the model's picks or an edge (with none today, those showed an empty page)", async () => {
  const store = await getStore();
  const none = { ...store, flags: [], meta: { ...store.meta, tiers: { best: 0, edge: 0 } } };   // no pick in the scan, as live
  for (const p of BUILTIN_PRESETS) {
    const s = get(p.id);
    expect([s.view, s.verdicts, s.edge_min, s.edge_low_positive], p.name).toEqual(["markets", undefined, undefined, undefined]);
  }
  for (const id of ["builtin:best-bets", "builtin:most-likely", "builtin:nfl-favorites", "builtin:longshots"]) expect(apply(none, get(id)).total, id).toBeGreaterThan(0);
  expect(apply(none, { ...get("builtin:longshots"), group_by_event: false }).rows.every((r) => r.side.ask < 1 / 3)).toBe(true);
});

it("savePresetFromState stores the view and a share link reproduces it", async () => {
  const state = { ...defaultState(), topics: ["sports.nfl"], edge_min: 0.02, page: 3 };
  const p = await savePresetFromState(state, " NFL edges ");
  expect(p.name).toBe("NFL edges");
  expect(sameView(presetState(p.query), state)).toBe(true);
  expect((await getRepo().presets.list()).length).toBe(1);
  const url = new URL(shareLink(state, p.name, "http://x/markets"));
  expect(url.searchParams.get(SHARE_KEY)).toBe("NFL edges");
  expect(sameView(parse(url.searchParams), state)).toBe(true);
});

// FilterState <-> URL query (docs/04 § URL encoding). Short keys, defaults omitted, arrays comma-joined,
// booleans 1/0, sort "key.dir". parse() ignores unknown keys and drops invalid values (falls back to default).
import { FilterState, defaultState } from "./state";
import { KEYS } from "./keys";
export { KEYS };

const DEFAULTS = defaultState();
const sortStr = (s: FilterState["sort"]) => `${s.key}.${s.dir}`;

export function serialize(f: FilterState): URLSearchParams {
  const out = new URLSearchParams();
  for (const [short, [field, kind]] of Object.entries(KEYS)) {
    const v = f[field];
    if (v === undefined) continue;
    if (field === "sort") {
      if (sortStr(f.sort) !== sortStr(DEFAULTS.sort)) out.set(short, sortStr(f.sort));
      continue;
    }
    if (v === DEFAULTS[field]) continue;
    if (kind === "list") out.set(short, (v as string[]).join(","));
    else if (kind === "bool") out.set(short, v ? "1" : "0");
    else out.set(short, String(v));
  }
  return out;
}

export const toQuery = (f: FilterState) => {
  const s = serialize(f).toString();
  return s ? `?${s}` : "";
};

export function parse(input: URLSearchParams | string | Record<string, string | string[] | undefined>): FilterState {
  const params =
    input instanceof URLSearchParams ? new URLSearchParams(input)
    : typeof input === "string" ? new URLSearchParams(input)
    : new URLSearchParams(Object.entries(input).flatMap(([k, v]) => (v === undefined ? [] : [[k, Array.isArray(v) ? v[0] : v]])));
  // F3: the long names `topic` and `venue` read as `t` and `ven` (links and docs use them; serialize() writes the short keys)
  for (const [long, short] of [["topic", "t"], ["venue", "ven"], ["side", "sd"]] as const)   // `side`: links from before Jan 1; an opened bet's side=0 is no side here and is dropped below
    if (params.has(long) && !params.has(short)) params.set(short, params.get(long)!);
  const shape = FilterState.shape;
  const obj: Record<string, unknown> = {};
  for (const [short, [field, kind]] of Object.entries(KEYS)) {
    const raw = params.get(short);
    if (raw === null) continue;
    let v: unknown;
    if (field === "sort") {
      const [key, dir] = raw.split(".");
      v = { key, dir };
    } else if (kind === "list") v = raw.split(",").filter(Boolean);
    else if (kind === "bool") v = raw === "1" || raw === "true" ? true : raw === "0" || raw === "false" ? false : undefined;
    else if (kind === "num") v = raw.trim() === "" ? undefined : Number(raw);
    else v = raw;
    if (v === undefined || (Array.isArray(v) && v.length === 0)) continue;
    if (shape[field].safeParse(v).success) obj[field] = v;
  }
  // Yesterday's "Closes today" (a tab left open, an old link): nothing can match it any more, so it is no filter. Picked days have a first day too and stay.
  if (typeof obj.closes_to === "number" && obj.closes_from === undefined && obj.closes_to * 1000 < Date.now()) delete obj.closes_to;
  return FilterState.parse(obj);
}

/** QA-A #47: the URL asked for a sort parse() can't use ("s=bogus.up"); the page falls back to its default order and
 *  says so instead of silently ignoring it. */
export function sortRejected(input: URLSearchParams): boolean {
  const raw = input.get("s");
  if (raw === null) return false;
  const [key, dir] = raw.split(".");
  return !FilterState.shape.sort.safeParse({ key, dir }).success;
}

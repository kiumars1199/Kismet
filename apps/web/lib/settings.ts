// Site settings from public.app_settings (T-140), read with the service role and cached 60 s per instance.
// app_settings has RLS on and no policies: the browser never reads it, the banner reaches pages via the server.
// Any failure (no DB, demo mode, table missing) = the last good value, else the defaults (today's behavior).
import "server-only";
import { adminEnabled, supabaseAdmin } from "@/lib/auth/server";
import { DEMO_MODE } from "@/lib/config";
import { parseSettings, setSettingsSnapshot, settingsNow, type Settings } from "@/lib/settings-core";

const SETTINGS_TTL_MS = 60_000;
/** The longest a page waits for the settings. A healthy read takes well under a second. */
export const SETTINGS_WAIT_MS = 3_000;
const g = globalThis as { __meSettingsAt?: number; __meSettingsLoad?: Promise<Settings> };

async function load(): Promise<Settings> {
  if (DEMO_MODE || !adminEnabled()) return settingsNow();
  try {
    // The read ends (Dec 26). Sign up, Log in and every signed-in page wait for it, and nothing limited it: with a database that took
    // the request and never answered, "Create account" got no answer at all (measured: none in 45 s; 3 s once, then at once, with
    // this). After SETTINGS_WAIT_MS it fails like any other failed read, below. An aborted read is not repeated by the database client
    // (which repeats "no answer" for 7 s), so this is also the longest a database that is down holds those up, once a minute.
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), SETTINGS_WAIT_MS);
    const { data, error } = await supabaseAdmin().from("app_settings").select("key, value").abortSignal(stop.signal).then((r) => { clearTimeout(timer); return r; });
    if (error) throw new Error(error.message);
    const s = parseSettings(data as { key: string; value: unknown }[]);
    setSettingsSnapshot(s);
    return s;
  } catch (e) {
    console.error("[settings] read failed, keeping the last value:", (e as Error).message);
    return settingsNow();
  }
}

export async function getSettings(): Promise<Settings> {
  if (g.__meSettingsLoad && Date.now() - (g.__meSettingsAt ?? 0) < SETTINGS_TTL_MS) return g.__meSettingsLoad;
  g.__meSettingsAt = Date.now();
  return (g.__meSettingsLoad = load());
}

/** After an admin write: the next read on this instance goes to the DB (others catch up within the TTL). */
export const bustSettings = () => void (g.__meSettingsLoad = undefined);

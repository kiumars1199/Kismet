// Reading from our own server, with an end. Small on its own: the header (lib/me.ts) is on every page.

/** No answer after this long: ask once more. A phone's connection can stall for good while a new request gets straight through. */
export const AGAIN_MS = 6_000;
/** The first request failed outright while the phone says it is online: ask once more after this long. Back from another app, an iPhone sends the
 *  first request down a connection that died meanwhile, and it fails at once ("Load failed"); the next one opens a new connection (Dec 25). */
export const RETRY_MS = 400;
/** Then stop waiting, so the page can say so and offer "Try again". It waited for ever: grey boxes and no word (Dec 24). */
export const GIVE_UP_MS = 25_000;

/** fetch for reading, with an end. The first answer wins and the other request is dropped. `finish` once the answer has been read. */
export async function ask(path: string, init?: RequestInit): Promise<{ res: Response; finish: () => void }> {
  const outer = init?.signal;
  const tries: AbortController[] = [];
  const drop = (reason?: unknown) => tries.forEach((t) => t.abort(reason));
  const onOuter = () => drop(outer?.reason);
  let again: ReturnType<typeof setTimeout> | undefined;
  const end = setTimeout(() => drop(new TypeError(`${path}: no answer`)), GIVE_UP_MS);
  const finish = () => { clearTimeout(again); clearTimeout(end); outer?.removeEventListener("abort", onOuter); };
  outer?.addEventListener("abort", onOuter);
  try {
    const res = await new Promise<Response>((resolve, reject) => {
      let waiting = 0, won = false;
      const start = () => {
        const mine = new AbortController();
        tries.push(mine); waiting++;
        if (outer?.aborted) mine.abort(outer.reason);
        fetch(path, { ...init, signal: mine.signal }).then((r) => {
          if (won) return;
          won = true;
          clearTimeout(again);
          tries.forEach((t) => t !== mine && t.abort());
          resolve(r);
        }, (e) => {
          if (--waiting > 0 || won) return;
          clearTimeout(again);
          const once = tries.length === 1 && !mine.signal.aborted && !path.startsWith("/api/book") && !(typeof navigator !== "undefined" && navigator.onLine === false);
          if (once) again = setTimeout(start, RETRY_MS); else reject(e);
        });
      };
      start();
      // the live price is asked for again every 5 s anyway, and is slow when the venue is: a second request would only add to that
      if (!path.startsWith("/api/book")) again = setTimeout(start, AGAIN_MS);
    });
    return { res, finish };
  } catch (e) { finish(); throw e; }
}

/** fetch for reading, for callers that read the answer themselves: asked again and ended as above (the end covers reading the answer too). */
export const fetchTwice = async (path: string, init?: RequestInit): Promise<Response> => (await ask(path, init)).res;

/** The database client asks again by itself: three more times over 7 seconds (after 1, 2 and 4 s) when a read got no answer at all
 *  (status 0) or "not ready" (503, 520). That is postgrest-js's own fetchWithRetry, for reads only. Asking once more on top only doubles
 *  the wait: with the database down, each "who am I?" took 14 s to fail instead of 7, and a sign-in the same (Dec 26).
 *  Any other failure (500, 502, 504) the client does not repeat, so a second ask is still worth it there. */
export const clientRetried = (status: number | undefined): boolean => status === 0 || status === 503 || status === 520;

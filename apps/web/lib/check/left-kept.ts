// How many Free checks are left today, kept in this browser (Dec 28). The page learned the number only from a check's answer, so after
// the day's check was used, the empty Check a bet page went back to "Free plan: 1 check a day" and a search listed bets as if one could
// be checked; the person found out on tapping a row. The last answer is kept for the rest of the (UTC) day, the day the server counts
// by, and for the same person: an account, or signed out. It only words a line; the server still decides every check.
export const LEFT_KEY = "kismet:checks-left";

const day = (now: number) => new Date(now).toISOString().slice(0, 10);
const who = (userId: string | null | undefined) => userId ?? "out";

export function keepLeft(left: number | null, userId: string | null | undefined, now = Date.now()): void {
  try {
    if (left === null || !Number.isFinite(left)) return window.localStorage.removeItem(LEFT_KEY);
    window.localStorage.setItem(LEFT_KEY, `${day(now)}|${who(userId)}|${Math.max(0, Math.floor(left))}`);
  } catch { /* storage off: the line stays general */ }
}

export function keptLeft(userId: string | null | undefined, now = Date.now()): number | null {
  try {
    const [d, w, n] = (window.localStorage.getItem(LEFT_KEY) ?? "").split("|");
    if (d !== day(now) || w !== who(userId) || !/^\d{1,3}$/.test(n ?? "")) return null;
    return Number(n);
  } catch { return null; }
}

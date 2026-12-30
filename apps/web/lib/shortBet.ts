/** A bet's name in at most `room` characters. "Luke Humphries vs Jermaine Wattimena: Jermaine Wattimena not to win" ends with its side, and cutting that end
 *  names the opposite bet, so the game before the colon gives way instead: "Luke Humphries…: Jermaine Wattimena not to win". */
export function shortBet(name: string, room: number): string {
  if (name.length <= room) return name;
  const at = name.lastIndexOf(": "), side = at < 0 ? "" : name.slice(at + 2), left = room - side.length - 3;   // 3: "…: "
  if (side && left >= 8) return `${name.slice(0, left).trimEnd()}…: ${side}`;
  if (side && side.length <= room) return side;
  return `${name.slice(0, room - 1).trimEnd()}…`;
}

/** About what a phone shows of a notification's title, on its one line. */
const PHONE_TITLE = 40;
/** An alert in a phone's notification. The title is one line there and the side stands at its end, so "DARTS · Luke Humphries vs Jermaine Watt…" never said
 *  which bet it was: a long name is shortened in the title with its side kept, and stands whole on the text's first line. */
export function phoneWords(title: string, message: string): { title: string; body: string } {
  if (title.length <= PHONE_TITLE || !title.includes(": ") || title.startsWith("Parlay")) return { title, body: message };
  const name = title.slice(title.indexOf(" · ") < 0 ? 0 : title.indexOf(" · ") + 3);
  return name.length <= PHONE_TITLE ? { title: name, body: message } : { title: shortBet(name, PHONE_TITLE), body: [name, message].filter(Boolean).join("\n") };
}

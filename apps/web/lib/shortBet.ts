/** A bet's name in at most `room` characters. "Luke Humphries vs Jermaine Wattimena: Jermaine Wattimena not to win" ends with its side, and cutting that end
 *  names the opposite bet, so the game before the colon gives way instead: "Luke Humphries…: Jermaine Wattimena not to win". */
export function shortBet(name: string, room: number): string {
  if (name.length <= room) return name;
  const at = name.lastIndexOf(": "), side = at < 0 ? "" : name.slice(at + 2), left = room - side.length - 3;   // 3: "…: "
  if (side && left >= 8) return `${name.slice(0, left).trimEnd()}…: ${side}`;
  if (side && side.length <= room) return side;
  return `${name.slice(0, room - 1).trimEnd()}…`;
}

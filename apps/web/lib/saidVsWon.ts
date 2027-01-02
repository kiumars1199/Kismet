/** Results: our average chance against how often the picks won, in one plain sentence (both 0 to 1), from the whole percentages shown above it. */
export function saidVsWon(said: number, won: number): string {
  const d = Math.round(said * 100) - Math.round(won * 100), pts = `${Math.abs(d)} points`;
  if (Math.abs(d) <= 2) return "Our chances have held up: the picks won about as often as we said.";
  return d > 0 ? `Our chances were ${pts} too high: the picks won less often than we said.` : `Our chances were ${pts} too low: the picks won more often than we said.`;
}

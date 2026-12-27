/** One choice can fill two fields ("Pays 1.5–2x" is a least and a most): it counts once. */
export const choices = (keys: string[]): number => new Set(keys.map((k) => k.replace(/_(min|max|from|to|within_h|after_h)$/, ""))).size;

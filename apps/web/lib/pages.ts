/** The database returns at most this many rows a read, and says nothing about the rest. */
export const PAGE = 1000;
type Read<T> = PromiseLike<{ data: T[] | null; error: { message: string } | null }>;

/** Every row, page by page, up to maxPages. The query needs a fixed order (end it with the id). Throws when a page can't be read: half a list looks like a whole one. */
export async function readPages<T>(page: (from: number, to: number) => Read<T>, what: string, maxPages = 20): Promise<T[]> {
  const all: T[] = [];
  for (let n = 0; n < maxPages; n++) {
    const { data, error } = await page(n * PAGE, (n + 1) * PAGE - 1);
    if (error) throw new Error(`${what} read: ${error.message}`);
    all.push(...(data ?? []));
    if ((data?.length ?? 0) < PAGE) break;
  }
  return all;
}

/** A read by a list of ids, 100 at a time: the ids go in the web address, and one with several hundred is refused. */
export async function readByIds<T>(ids: string[], read: (some: string[]) => Promise<T[]>): Promise<T[]> {
  const parts: string[][] = [];
  for (let i = 0; i < ids.length; i += 100) parts.push(ids.slice(i, i + 100));
  return (await Promise.all(parts.map(read))).flat();
}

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

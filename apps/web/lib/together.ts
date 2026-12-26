/** Runs `save` on every item, `size` at a time: one by one, each waited for the server's answer to the last. A group always finishes; then its first
 *  failure is thrown, so nothing more is sent and SaveFailed can say why. */
export async function together<T>(items: T[], size: number, save: (item: T) => Promise<unknown>): Promise<void> {
  for (let i = 0; i < items.length; i += size) {
    const failed = (await Promise.allSettled(items.slice(i, i + size).map(save))).find((r) => r.status === "rejected");
    if (failed) throw failed.reason;
  }
}

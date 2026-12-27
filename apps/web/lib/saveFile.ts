/** Save a file the page made itself. The file's address is kept for a minute: Safari on an iPhone first asks "Do you want to download?", and three of the
 *  four buttons had thrown the file away by the time the person said yes (Dec 27). */
export function saveFile(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

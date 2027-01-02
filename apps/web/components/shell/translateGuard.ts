// Chrome's "Translate this page" (and the like) replaces each piece of text on the page with a <font> element of its own. React still holds
// the pieces it made. The next time it took one out, or put something in front of one, the browser threw ("The node to be removed is not a
// child of this node"), and the whole page became "Something went wrong on our side": on a translated Pricing, choosing Monthly; on a
// translated Sign up, choosing "Email link" (Dec 25). And when React only changed the words of a piece, nothing threw and nothing changed:
// a bet's page, switched to "Not Houston", went on saying "Bet Houston" and "$10 → $12.04".
//
// So the page remembers which <font> stands for which piece. Before React changes, removes or inserts next to a replaced piece, the piece is
// put back where its <font> is; React's own step then works as on any page, and the translator translates the new words as it does any other
// change. When the stand-in can't be found, the step is skipped instead of throwing (the known stopgap, React issue 11538).
// On a page nobody translated there is no <font> (the site has none), so nothing is remembered and every call is the browser's own.
//
// Loaded with components/shell/PageError.tsx, so it is in the code every page runs before anything can be tapped.

type Guarded = Node & { __translateGuard?: true };

/** A replaced piece of text → the element that stands for it, and back (one element may stand for several pieces side by side). */
const standIn = new WeakMap<Node, Element>();
const stoodFor = new WeakMap<Element, Text[]>();
const isFont = (n: Node | null | undefined): n is Element => n?.nodeName === "FONT";

/** Notes the pieces of text that were swapped for a <font>, whether in one step or as "put the font beside it, then take the text out". */
export function noteReplaced(records: readonly MutationRecord[]): void {
  let added: Set<Node> | null = null;
  for (const r of records) for (const n of r.addedNodes) if (isFont(n)) (added ??= new Set()).add(n);
  if (!added) return;
  const fresh = (n: Node | null | undefined) => (isFont(n) && added.has(n) ? n : null);
  for (const r of records) for (const n of r.removedNodes) {
    if (n.nodeType !== 3 || n.parentNode) continue;
    const font = fresh(r.addedNodes[0]) ?? fresh(r.previousSibling) ?? fresh(r.nextSibling);
    if (!font) continue;
    standIn.set(n, font);
    const all = stoodFor.get(font);
    if (!all) stoodFor.set(font, [n as Text]);
    else if (!all.includes(n as Text)) all.push(n as Text);
  }
}

/** Puts a replaced piece (and any that share its stand-in) back on the page. Nothing to do for a piece nobody replaced. */
function putBack(n: Node): void {
  const font = standIn.get(n);
  if (!font) return;
  const texts = stoodFor.get(font) ?? [];
  for (const t of texts) standIn.delete(t);
  stoodFor.delete(font);
  if (font.parentNode) font.replaceWith(...texts);
}

export function guardAgainstTranslation(proto: Guarded | undefined = typeof Node === "function" ? (Node.prototype as Guarded) : undefined): void {
  if (!proto || proto.__translateGuard) return;
  const remove = proto.removeChild, insert = proto.insertBefore, value = Object.getOwnPropertyDescriptor(proto, "nodeValue");
  proto.removeChild = function <T extends Node>(this: Node, child: T): T {
    if (child.parentNode !== this) putBack(child);
    if (child.parentNode !== this) return child;   // nothing of ours to take out
    return remove.call(this, child) as T;
  };
  proto.insertBefore = function <T extends Node>(this: Node, node: T, before: Node | null): T {
    if (before && before.parentNode !== this) putBack(before);
    if (before && before.parentNode !== this) return node;   // its neighbour is gone: there is no place to put it
    return insert.call(this, node, before) as T;
  };
  if (value?.set && value.get) Object.defineProperty(proto, "nodeValue", {
    ...value,
    set(this: Node, v: string | null) {
      if (!this.parentNode) putBack(this);   // React changing the words of a piece that is no longer on the page
      value.set!.call(this, v);
    },
  });
  if (typeof MutationObserver === "function" && typeof document !== "undefined") new MutationObserver(noteReplaced).observe(document, { childList: true, subtree: true });
  Object.defineProperty(proto, "__translateGuard", { value: true });
}

guardAgainstTranslation();

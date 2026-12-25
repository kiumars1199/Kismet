// Chrome's "Translate this page" (and the like) replaces each piece of text on the page with an element of its own. React still holds
// the pieces it made. The next time it takes one out, or puts something in front of one, the browser throws ("The node to be removed
// is not a child of this node"), and the whole page became "Something went wrong on our side": on a translated Pricing, choosing
// Monthly; on a translated Sign up, choosing "Email link" (Dec 25).
//
// The known stopgap (React issue 11538): when the piece is no longer where React left it, do nothing instead of throwing. The cost is
// that such a line can keep its old words on a translated page, so lines whose words must be right (a price) are also given a `key`
// where they are written, which makes React swap the whole element: that always works. On a page nobody translated, nothing changes:
// these only differ from the browser's own in the case that used to throw.
//
// Loaded with components/shell/PageError.tsx, so it is in the code every page runs before anything can be tapped.

type Guarded = Node & { __translateGuard?: true };

export function guardAgainstTranslation(proto: Guarded | undefined = typeof Node === "function" ? (Node.prototype as Guarded) : undefined): void {
  if (!proto || proto.__translateGuard) return;
  const remove = proto.removeChild, insert = proto.insertBefore;
  proto.removeChild = function <T extends Node>(this: Node, child: T): T {
    if (child.parentNode !== this) return child;   // already replaced by the translator: nothing of ours to take out
    return remove.call(this, child) as T;
  };
  proto.insertBefore = function <T extends Node>(this: Node, node: T, before: Node | null): T {
    if (before && before.parentNode !== this) return node;   // its neighbour was replaced: there is no place to put it
    return insert.call(this, node, before) as T;
  };
  Object.defineProperty(proto, "__translateGuard", { value: true });
}

guardAgainstTranslation();

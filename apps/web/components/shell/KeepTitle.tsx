"use client";
// The 404 page's tab title (Dec 24). The server's HTML says "Page not found · Kismet", but the page data that comes with it carries the
// title of the route that was asked for, and the browser put that one in a moment later: a dead bet link read "Market · Kismet" in the
// tab, the history and the share sheet. This holds the title while the 404 is on screen and hands back the other one when it leaves.
import { useEffect } from "react";

export function KeepTitle({ title }: { title: string }) {
  useEffect(() => {
    let theirs = document.title === title ? null : document.title;   // what the framework thinks the title is, to give back on the way out
    const hold = () => { if (document.title !== title) { theirs = document.title; document.title = title; } };
    hold();
    const watch = new MutationObserver(hold);
    watch.observe(document.head, { subtree: true, childList: true, characterData: true });
    return () => {
      watch.disconnect();
      // back to the title the framework last set, so its next change is still a change to it (it skips a title it believes is already there)
      if (theirs !== null && document.title === title) document.title = theirs;
    };
  }, [title]);
  return null;
}

"use client";
// A page is drawn before its code has loaded: a second or two on a slow phone. A tap on a button in that time did nothing at all, and had to be made
// again (Dec 28: "Kalshi" and "More filters" on All bets, "+ Add" on Parlay). Links and forms work without code; buttons don't. A few lines in the
// page itself (EARLY_TAPS, app/layout.tsx) keep the last such tap, and it is made again here, once, as soon as its button works.
import { useLayoutEffect } from "react";
import { takenOver } from "@/lib/earlyText";

type Early = { tap: { el: HTMLElement; at: number; e: Event } | null; mark?: string; typed: Map<Element, string>; stop: () => void };
declare global { interface Window { __early?: Early } }

/** A tap older than this is not made again: the person has moved on. */
const KEEP_MS = 6_000;
/** React has taken this button over (it marks every element it does). Parts of a page can be ready later than the rest. */
const ready = (el: HTMLElement) => Object.keys(el).some((k) => k.startsWith("__reactProps$"));

/** A list, or a box for words or a number: not a password, an email or a tick, which their own forms look after. */
const isBox = (el: Element): el is HTMLInputElement | HTMLSelectElement =>
  el instanceof HTMLSelectElement || (el instanceof HTMLInputElement && ["text", "search", "number", "tel"].includes(el.type));

/** Tells React what a box holds, as if it were typed now: it had taken the letters for the box's first value, so nothing followed them. */
function typeAgain(el: HTMLInputElement | HTMLSelectElement, value: string) {
  const list = el instanceof HTMLSelectElement;
  el.value = value === "" ? " " : "";   // another value first, or React sees no change
  Object.getOwnPropertyDescriptor((list ? HTMLSelectElement : HTMLInputElement).prototype, "value")!.set!.call(el, value);
  el.dispatchEvent(new Event(list ? "change" : "input", { bubbles: true }));
}

/** A box that no code has taken over by now never will be. */
const WAIT_MS = 30_000;
/** The calculators and Settings (Dec 31): "50" typed early stayed in the box over an answer for $10, and a state picked early was shown but not saved.
 *  The clock runs only while a box waits: left on, it woke the phone 20 times a second for as long as a page was open. */
function keepTyped() {
  const typed = new Map<Element, { value: string; at: number }>();
  let timer = 0;
  const stop = () => { clearInterval(timer); timer = 0; };
  const look = () => {
    for (const [el, { value, at }] of typed) {
      const waits = el.isConnected && !ready(el as HTMLElement);
      if (waits && Date.now() - at < WAIT_MS) continue;
      typed.delete(el);
      if (!waits && el.isConnected && isBox(el) && !takenOver.has(el)) typeAgain(el, value);
    }
    if (!typed.size) stop();
  };
  return {
    add: (el: Element, value: string) => { typed.set(el, { value, at: Date.now() }); timer ||= window.setInterval(look, 50); },
    drop: (el: Element) => { if (typed.delete(el) && !typed.size) stop(); },
    stop,
  };
}

/** What a button is until the code is here, where a tap needs an answer at once (Log in): a link to a mark in the page. */
const STAND_IN = "a[href^='#']";
/** How long the browser gets to make the tap itself, as it does for a finger on most phones. */
const OWN_TAP_MS = 120;
/** A press that went down on a stand-in link and came up on the real button that had just taken its place was no tap at all: the browser wants both ends
 *  on one element. About one early tap in two hundred on Log in was lost that way (Jan 2). It is made on the button, once. */
function pressesAcross() {
  const from = (el: Element | null | undefined) => (el ? { el, box: el.getBoundingClientRect() } : null);
  let down = from(document.querySelector(`${STAND_IN}:active`)), timer = 0;   // pressed before this code ran, and still held
  const press = (e: PointerEvent) => { clearTimeout(timer); down = from((e.target as Element | null)?.closest?.(STAND_IN)); };
  const up = (e: PointerEvent) => {
    const was = down;
    down = null;
    if (!was || was.el.isConnected || e.clientX < was.box.left || e.clientX > was.box.right || e.clientY < was.box.top || e.clientY > was.box.bottom) return;
    const b = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>("button");
    if (b) timer = window.setTimeout(() => b.click(), OWN_TAP_MS);
  };
  const click = (e: MouseEvent) => { if (e.isTrusted && (e.target as Element | null)?.closest?.("button")) clearTimeout(timer); };
  window.addEventListener("pointerdown", press, true); window.addEventListener("pointerup", up, true); window.addEventListener("click", click, true);
  return () => { clearTimeout(timer); window.removeEventListener("pointerdown", press, true); window.removeEventListener("pointerup", up, true); window.removeEventListener("click", click, true); };
}

export function EarlyTaps() {
  // a layout effect: it runs in the same step as the page becomes live, so no tap falls between "kept" and "handled"
  useLayoutEffect(() => {
    let forget = () => {};
    /** Makes the tap again once its button works. A newer tap counts instead. */
    const keep = (el: HTMLElement, at: number) => {
      const go = () => {
        if (Date.now() - at > KEEP_MS || !el.isConnected) return forget();
        if (!ready(el)) return;
        forget();
        el.click();
      };
      const timer = window.setInterval(go, 50), soon = window.setTimeout(go, 0);
      forget = () => { clearInterval(timer); clearTimeout(soon); };
    };
    const newer = () => forget();
    // The rest of a page can be ready a second after its top (Today's cards on a slow phone): a star tapped then did nothing (Dec 31).
    const late = (e: MouseEvent) => {
      const b = (e.target as Element | null)?.closest?.("button");
      if (!e.isTrusted || !b || b.type !== "button" || ready(b)) return;
      const at = Date.now();
      forget();
      const seen = window.setTimeout(() => { if (!ready(b)) keep(b, at); }, 0);   // ready by now: this very tap woke it, and React handed it over
      forget = () => clearTimeout(seen);
    };
    const typed = keepTyped(), stopPresses = pressesAcross();
    const lateTyped = (e: Event) => {
      const el = e.target as Element;
      if (!e.isTrusted || !isBox(el)) return;
      if (ready(el)) typed.drop(el); else typed.add(el, el.value);
    };
    window.addEventListener("input", lateTyped, true);
    document.addEventListener("pointerdown", newer, true);
    window.addEventListener("click", late, true);   // on the window: before React, which listens on the document
    const early = window.__early;
    window.__early = undefined;
    early?.stop();
    // Next notes the address as it starts and writes it back a moment later: a stand-in link tapped in between ("Forgot password?", Pricing's
    // "Monthly") lost its mark, and with it the tap (Jan 2, about one in two hundred). It is put back before the page looks for it.
    if (early?.mark && early.mark.length > 1 && !window.location.hash) window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search + early.mark);
    early?.typed.forEach((value, el) => { if (isBox(el)) typed.add(el, value); });
    if (early?.tap && window.event !== early.tap.e) keep(early.tap.el, early.tap.at);   // the same event: this very tap woke the page, and React hands it to the button itself
    return () => { forget(); typed.stop(); stopPresses(); window.removeEventListener("input", lateTyped, true); document.removeEventListener("pointerdown", newer, true); window.removeEventListener("click", late, true); };
  }, []);
  return null;
}

"use client";
// F6: "How to bet this": a 3-step guide for the venue and a link that opens the market there. Used on /check; the BetCard
// button is a separate task (BetCard is shared). Steps and sources: lib/venues/guides.ts.
import { dayText } from "@/lib/intl";
import { useRef, useState } from "react";
import { RiskNote } from "@/components/trade/RiskNote";
import { StateLink, useAvailability } from "@/components/venues/VenueAvailability";
import { availabilityNote, defaultVenue, GUIDES, venueStatus, type VenueId } from "@/lib/venues/guides";

/** `side`: the side that was checked ("Texans"). The steps are each venue's own, in its words ("choose Yes or No"), and a first-time
 *  visitor whose bet read "Texans" did not know which that was (Jan 1). One line under the steps names it. */
export function HowToBet({ links, side }: { links: { venue: VenueId; url: string | null }[]; side?: string }) {
  const { stateName, statuses } = useAvailability();
  const status = (v: VenueId) => venueStatus(v, statuses);
  const [open, setOpen] = useState(false);
  const [venue, setVenue] = useState<VenueId | null>(null);
  // Closing puts focus back on the button that opened it (Dec 28, accessibility review). "Close" sits inside the panel, so it went away
  // with it and focus fell to the top of the page; and Escape, which closes everything else that opens here, did nothing.
  const toggle = useRef<HTMLButtonElement>(null);
  const close = () => { setOpen(false); toggle.current?.focus(); };
  if (!links.length) return null;
  // Never assume a venue: preselect one only if it is known available; otherwise the user picks.
  const pick = venue ?? defaultVenue(links, status);
  const cur = links.find((l) => l.venue === pick) ?? null;
  const g = cur ? GUIDES[cur.venue] : null;
  return (
    <div onKeyDown={(e) => { if (e.key === "Escape" && open) { e.stopPropagation(); close(); } }}>
      <button ref={toggle} type="button" aria-expanded={open} aria-controls="howto-panel" onClick={() => setOpen(!open)}
        className="min-h-11 rounded-input border border-border px-4 text-sm font-semibold text-soft hover:border-accent-border">
        How to bet this
      </button>
      {open && (
        <section id="howto-panel" aria-label="How to bet this" data-testid="howto" className="mt-3 flex flex-col gap-3 rounded-card border border-border bg-bg p-4">
          <div role="group" aria-label="Venue" className="flex flex-col gap-2">
            <p className="text-sm text-soft">{cur ? "Where to bet:" : "Pick where you want to bet:"}</p>
            <div className="flex flex-wrap gap-2">
              {links.map((l) => (
                <button key={l.venue} type="button" aria-pressed={l.venue === cur?.venue} data-testid={`howto-venue-${l.venue}`} onClick={() => setVenue(l.venue)}
                  className={`min-h-11 rounded-input border px-3 text-left text-sm ${l.venue === cur?.venue ? "border-accent text-accent-soft" : "border-border text-soft"}`}>
                  <span className="block font-semibold">{GUIDES[l.venue].name}</span>
                  <span data-testid="howto-avail" className={`block text-xs ${status(l.venue) === "restricted" ? "text-warning" : "text-muted"}`}>{availabilityNote(l.venue, status(l.venue), stateName)}</span>
                </button>
              ))}
            </div>
            {/* Two sites and no state (Jan 1): both read "Check … for your state", and a first-time visitor could not tell which to pick.
                The state picker answers it (each site then says available or not), so the way to it sits right under the choice. */}
            {!stateName && links.length > 1 && (
              <p data-testid="howto-which" className="text-[13px] text-soft">Not sure which? <StateLink>Pick your state</StateLink> and each one says if you can bet there.</p>
            )}
          </div>
          {/* Not available in the chosen state (Dec 28): the steps ("Sign up… Add money…") and the bright "Open on Polymarket" button
              stood right under "Polymarket: not available in Nevada". Now it says so once, with the way to change the state if it
              is the wrong one, and gives no steps to a place the person can't bet. */}
          {cur && g && status(cur.venue) === "restricted" && (
            <p data-testid="howto-restricted" className="text-sm text-soft">
              <span className="text-warning">{availabilityNote(cur.venue, "restricted", stateName)}.</span>{" "}
              So there are no steps to show for it. Wrong state? <StateLink>Change it</StateLink>
            </p>
          )}
          {cur && g && status(cur.venue) !== "restricted" && (
            <>
              <h3 className="font-heading text-[17px] font-bold">Bet on {g.name}</h3>
              <ol data-testid="howto-steps" className="flex list-decimal flex-col gap-2 pl-5 text-sm text-soft">
                {g.steps.map((s) => <li key={s.text}>{s.text}</li>)}
              </ol>
              {side && <p data-testid="howto-side" className="text-sm text-soft">The side you checked here is <strong className="font-semibold text-text">{side}</strong>. Make sure that is the one you pick there.</p>}
              <details data-testid="howto-sources" className="text-[13px] text-muted">
                <summary className="min-h-11 cursor-pointer py-2">Where these steps come from</summary>
                <ol className="flex list-decimal flex-col gap-1.5 pl-5 pb-2">
                  {g.steps.map((s) => (
                    <li key={s.text}>
                      <a href={s.source.url} target="_blank" rel="noopener noreferrer" className="break-all underline underline-offset-2">{s.source.url}</a>
                      <span className="block">Read {dayText(s.source.checked)}{s.source.printed ? `, page dated ${dayText(s.source.printed)}` : ""}</span>
                    </li>
                  ))}
                </ol>
              </details>
              <p data-testid="howto-avail-line" className="text-[13px] text-soft">
                {/* with a state set this was plain text, and a signed-out visitor had no way left to change it (Dec 28) */}
                {stateName ? <>{availabilityNote(cur.venue, status(cur.venue), stateName)}. <StateLink>Change state</StateLink></> : <StateLink>{availabilityNote(cur.venue, status(cur.venue), stateName)}</StateLink>}
              </p>
              {cur.url
                ? <><a data-testid="howto-link" href={cur.url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center self-start rounded-input bg-accent px-4 text-sm font-semibold text-on-accent hover:bg-accent-hover">Open on {g.name}</a><RiskNote className="!text-left" /></>
                : <p data-testid="howto-nolink" className="text-[13px] text-muted">We don&apos;t have a direct link to this market on {g.name}. Search for it there.</p>}
            </>
          )}
          <button type="button" onClick={close} className="min-h-11 self-start rounded-input border border-border px-4 text-sm text-soft">Close</button>
        </section>
      )}
    </div>
  );
}

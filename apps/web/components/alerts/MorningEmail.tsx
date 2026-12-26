"use client";
// The morning email's switch (F12). It could only be ticked during the first setup (Dec 25): skip that, or stop the email from its own link,
// and nothing on the site turned it back on. Every plan can have it, so it sits apart from the alerts, which come with Pro.
import { useCallback, useEffect, useRef, useState } from "react";
import { btnGhost, card, Switch } from "@/components/kit";
import { fetchTwice } from "@/lib/ask";
import { saidSignedOut } from "@/lib/signedOut";

const TITLE = "Morning email";

export function MorningEmail() {
  const [on, setOn] = useState<boolean | null>(null);   // null: not known yet
  const [problem, setProblem] = useState<"load" | "save" | null>(null);
  const saves = useRef(0);   // two quick taps: only the last one's answer counts

  const load = useCallback(async () => {
    setProblem(null);
    const r = await fetchTwice("/api/digest/optin", { cache: "no-store" }).then((x) => (x.ok ? (x.json() as Promise<{ on?: unknown }>) : null)).catch(() => null);
    if (typeof r?.on === "boolean") setOn(r.on); else setProblem("load");
  }, []);
  useEffect(() => { void load(); }, [load]);

  const save = async (next: boolean) => {
    const mine = ++saves.current;
    setOn(next);
    setProblem(null);
    // saying the same thing twice changes nothing, so a lost request is simply sent again
    const res = await fetchTwice("/api/digest/optin", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ on: next }) }).catch(() => null);
    if (!res?.ok && mine === saves.current) { setOn(!next); if (!saidSignedOut(res)) setProblem("save"); }
  };

  return (
    <section aria-label={TITLE} data-testid="morning-email" className={`${card} flex min-h-16 items-center gap-3 px-4 py-2`}>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="font-semibold">{TITLE}</span>
        <span className="text-[13px] text-faint">Up to 5 bets in your topics, once a day. Free too.</span>
        {problem && <span role="alert" className="text-[13px] text-warning">{problem === "load" ? "Couldn't load this switch." : "Couldn't save that. Try again."}</span>}
      </span>
      {problem === "load" ? <button type="button" className={btnGhost} onClick={() => void load()}>Try again</button>
        : <span className={on === null ? "invisible" : ""}><Switch label={TITLE} checked={on === true} onChange={(v) => void save(v)} /></span>}
    </section>
  );
}

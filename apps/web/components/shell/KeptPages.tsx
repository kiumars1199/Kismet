"use client";
// The browser keeps pages for a minute or so (next.config.ts staleTimes) and fetches the tabs ahead. A saved setting (payout range, topics,
// pause) changes what those pages show, so a save drops them all: the next tap asks the server again. Renders nothing.
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { onProfileSaved } from "@/lib/pageCache";

export function KeptPages() {
  const router = useRouter();
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => onProfileSaved(() => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => router.refresh(), 300);   // several taps in a row (topics) ask once
  }), [router]);
  return null;
}

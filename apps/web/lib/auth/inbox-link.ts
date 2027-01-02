// "Check your email" is the one step of sign-up that happens somewhere else, and where people are lost: they have to leave, find their
// inbox, and come back in the same browser. For the big web mail providers the address tells us where the inbox is, so one button
// goes there (Dec 24). The link carries nothing about the person: not their address, not where they came from.
export type InboxLink = { label: string; href: string };

// Gmail takes a search in the address: anything from Kismet in the last day, spam included (most "it never came" is the spam folder).
const GMAIL = "https://mail.google.com/mail/#search/" + encodeURIComponent("Kismet in:anywhere newer_than:1d");

const PROVIDERS: { domains: string[]; label: string; href: string }[] = [
  { domains: ["gmail.com", "googlemail.com"], label: "Open Gmail", href: GMAIL },
  { domains: ["outlook.com", "hotmail.com", "live.com", "msn.com"], label: "Open Outlook", href: "https://outlook.live.com/mail/" },
  { domains: ["yahoo.com", "ymail.com", "rocketmail.com"], label: "Open Yahoo Mail", href: "https://mail.yahoo.com/" },
  { domains: ["icloud.com", "me.com", "mac.com"], label: "Open iCloud Mail", href: "https://www.icloud.com/mail" },
  { domains: ["proton.me", "protonmail.com", "pm.me"], label: "Open Proton Mail", href: "https://mail.proton.me/" },
  { domains: ["aol.com"], label: "Open AOL Mail", href: "https://mail.aol.com/" },
];

/** The inbox for an email address, when its provider has one on the web we know. Work and school addresses have none: null. */
export function inboxLink(email: string): InboxLink | null {
  const at = email.lastIndexOf("@");
  if (at < 1) return null;
  const domain = email.slice(at + 1).trim().toLowerCase();
  const p = PROVIDERS.find((x) => x.domains.includes(domain));
  return p ? { label: p.label, href: p.href } : null;
}

import { describe, expect, it } from "vitest";
import { inboxLink } from "./inbox-link";

describe("inboxLink", () => {
  it.each([
    ["sam@gmail.com", "Open Gmail", "https://mail.google.com/"],
    ["sam@googlemail.com", "Open Gmail", "https://mail.google.com/"],
    ["Sam@GMAIL.com", "Open Gmail", "https://mail.google.com/"],
    ["sam@outlook.com", "Open Outlook", "https://outlook.live.com/"],
    ["sam@hotmail.com", "Open Outlook", "https://outlook.live.com/"],
    ["sam@live.com", "Open Outlook", "https://outlook.live.com/"],
    ["sam@yahoo.com", "Open Yahoo Mail", "https://mail.yahoo.com/"],
    ["sam@icloud.com", "Open iCloud Mail", "https://www.icloud.com/"],
    ["sam@me.com", "Open iCloud Mail", "https://www.icloud.com/"],
    ["sam@proton.me", "Open Proton Mail", "https://mail.proton.me/"],
    ["sam@aol.com", "Open AOL Mail", "https://mail.aol.com/"],
  ])("%s → %s", (email, label, origin) => {
    const l = inboxLink(email);
    expect(l?.label).toBe(label);
    expect(l?.href.startsWith(origin)).toBe(true);
  });
  it.each(["sam@mycompany.co", "sam@university.edu", "sam@gmail.com.evil.example", "sam@notgmail.com", "gmail.com", "sam@", "", "@gmail.com"])("%s has no button", (email) => {
    expect(inboxLink(email)).toBeNull();
  });
  it("the link never carries the address, and every link is https", () => {
    for (const d of ["gmail.com", "outlook.com", "yahoo.com", "icloud.com", "proton.me", "aol.com"]) {
      const href = inboxLink(`very.private.name@${d}`)!.href;
      expect(href).not.toContain("very.private.name");
      expect(href.startsWith("https://")).toBe(true);
    }
  });
  it("Gmail opens on a search for Kismet that includes the spam folder", () => {
    expect(decodeURIComponent(inboxLink("a@gmail.com")!.href)).toBe("https://mail.google.com/mail/#search/Kismet in:anywhere newer_than:1d");
  });
});

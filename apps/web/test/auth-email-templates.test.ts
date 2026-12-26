// Supabase Auth emails (confirm, magic link, reset, email change) carry the same footer as our own mail: the
// disclaimer and an unsubscribe link (docs/OVERNIGHT §3 item 10). The committed files in
// supabase/templates/ must match what lib/email/templates.ts renders; regenerate with UPDATE_TEMPLATES=1.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { AUTH_EMAILS, AUTH_EMAIL_LINKS, DISCLAIMER, authEmailHtml } from "@/lib/email/templates";

const DIR = join(__dirname, "../../../supabase/templates");
const BANNED = /\b(pick|lock|guaranteed|sure thing|can't lose)\b/i;

describe("Supabase auth email templates", () => {
  for (const kind of Object.keys(AUTH_EMAILS) as (keyof typeof AUTH_EMAILS)[]) {
    it(`${kind}: disclaimer, unsubscribe link, its link, committed copy up to date`, () => {
      const html = authEmailHtml(kind);
      expect(html).toContain(DISCLAIMER);
      expect(html).toContain(`href="${AUTH_EMAIL_LINKS[kind].replace(/&/g, "&amp;")}"`);
      expect(html).toContain('href="{{ .SiteURL }}/alerts"');
      expect(html).toMatch(/Unsubscribe/);
      expect(html).not.toMatch(BANNED);
      const file = join(DIR, `${kind}.html`);
      if (process.env.UPDATE_TEMPLATES === "1") writeFileSync(file, html + "\n");
      expect(existsSync(file)).toBe(true);
      expect(readFileSync(file, "utf8")).toBe(html + "\n");
    });
  }

  // Dec 25: {{ .ConfirmationURL }} only finished in the browser that asked for the email. Sign up in Safari, tap the link in the Gmail
  // app (or sign up inside TikTok, where the link opens in Safari): "That link didn't work".
  it("confirm, sign-in and reset links carry the token to our own page, so they work in any browser", () => {
    expect(AUTH_EMAIL_LINKS.confirmation).toBe("{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=email&redirect_to={{ .RedirectTo }}");
    expect(AUTH_EMAIL_LINKS.magic_link).toBe(AUTH_EMAIL_LINKS.confirmation);
    expect(AUTH_EMAIL_LINKS.recovery).toBe("{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=recovery&redirect_to={{ .RedirectTo }}");
    for (const kind of ["confirmation", "magic_link", "recovery"] as const) {
      expect(AUTH_EMAIL_LINKS[kind]).not.toContain("ConfirmationURL");
      expect(AUTH_EMAIL_LINKS[kind].endsWith("redirect_to={{ .RedirectTo }}"), "redirect_to is last: it has a ? of its own").toBe(true);
    }
  });
  it("changing an email address keeps Supabase's own link", () => {
    expect(AUTH_EMAIL_LINKS.email_change).toBe("{{ .ConfirmationURL }}");
  });
});

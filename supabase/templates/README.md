# Supabase Auth email templates

Supabase sends the sign-up confirmation, magic link, password reset and email-change emails itself. These files are
the Kismet versions (same layout, disclaimer and account link as our own mail), rendered from
`apps/web/lib/email/templates.ts` (`AUTH_EMAILS`). Don't edit them by hand: change the source and run
`UPDATE_TEMPLATES=1 npx vitest run test/auth-email-templates.test.ts` in `apps/web`.

Owner step: Supabase dashboard → Authentication → Email Templates. For each template paste the file's HTML and set
the subject:

| Template | File | Subject |
|---|---|---|
| Confirm signup | confirmation.html | Confirm your Kismet account |
| Magic Link | magic_link.html | Your Kismet sign-in link |
| Reset Password | recovery.html | Reset your Kismet password |
| Change Email Address | email_change.html | Confirm your new Kismet email |

## Links that work in any browser (Dec 25)

The confirm, magic-link and reset templates no longer use `{{ .ConfirmationURL }}`. That link only finished in the
browser that asked for the email: sign up in Safari, tap the link inside the Gmail app (or sign up inside TikTok,
where the link opens in Safari), and it ended on "That link didn't work".

They now link to `{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=…&redirect_to={{ .RedirectTo }}`.
Our own page ("Finish signing in") shows one button, and the 18+ box when that browser has not seen it, then signs
in whichever browser opened the link. Change Email Address keeps `{{ .ConfirmationURL }}`.

**Live since Dec 26 2026.** The three files are in the production dashboard, Site URL is `https://kismetodds.com`, and sign-up,
email link and password reset were each tried on the live site with the link opened in a different browser.

After pasting a changed template, test once:

1. Site URL (Authentication → URL Configuration) must be `https://kismetodds.com`: the links start with it.
2. In a private window, sign up with an address you can read. Open the email in a **different** browser or on
   your phone. You should see "Finish signing in", tick the box, tap Sign in, and land signed in.
3. Log out, choose "Forgot password?", open that email in a different browser: "Set a new password" should lead to
   the new-password page.
4. Log out, ask for an "Email link" on Log in, open it: it should sign you in.

If step 2, 3 or 4 fails, paste the previous template back (git history of this folder has it).

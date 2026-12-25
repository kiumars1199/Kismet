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

**Nothing changes for visitors until the three files are pasted into the dashboard.** The site handles both kinds
of link, so the old templates keep working until then. After pasting, test once before telling anyone:

1. Site URL (Authentication → URL Configuration) must be `https://kismetodds.com`: the links start with it.
2. In a private window, sign up with an address you can read. Open the email in a **different** browser or on
   your phone. You should see "Finish signing in", tick the box, tap Sign in, and land signed in.
3. Log out, choose "Forgot password?", open that email in a different browser: "Set a new password" should lead to
   the new-password page.
4. Log out, ask for an "Email link" on Log in, open it: it should sign you in.

If step 2, 3 or 4 fails, paste the old template back (git history of this folder has it) and tell us which step.
The one thing that could not be tried here is Supabase itself: these were tested against our stand-in for it.

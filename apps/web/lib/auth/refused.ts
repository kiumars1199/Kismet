// What the account service's refusals mean, for the answers the sign-up and log-in routes give. No imports, so it can be tested alone.

/** The address itself was refused (Supabase's `email_address_invalid`: a domain that takes no mail, a shape it will not send to). */
export const addressRefused = (error: { code?: string; message?: string } | null | undefined): boolean =>
  !!error && (error.code === "email_address_invalid" || /email address .* is invalid/i.test(error.message ?? ""));
/** What it can tell about accounts: next to nothing. The refusal may come only when an email is about to be sent, and none is sent to
 *  an address that already has a confirmed account; so at most it says that an address which cannot receive mail has no confirmed
 *  account, which such an address could not have got (confirming takes the email). */
export const ADDRESS_REFUSED = "That email address can't receive mail. Check it for a typo, or use another one.";

/** The form's own check (lib/auth/email-typo.ts) lets through a few addresses the server's does not ("sam..lee@gmail.com", "sam.@gmail.com",
 *  an ending with a digit). The server then answered for the whole form: "Enter a valid email and tick the box" with the box ticked, or
 *  "Enter a valid email and password." with a fine password (Jan 1). true: the email is the part that was turned down. */
export const emailRefused = (issues: readonly { path: readonly PropertyKey[] }[]): boolean => issues.some((i) => i.path[0] === "email");

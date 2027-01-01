// What the account service's refusals mean, for the answers the sign-up and log-in routes give. No imports, so it can be tested alone.

/** The address itself was refused (Supabase's `email_address_invalid`: a domain that takes no mail, a shape it will not send to). */
export const addressRefused = (error: { code?: string; message?: string } | null | undefined): boolean =>
  !!error && (error.code === "email_address_invalid" || /email address .* is invalid/i.test(error.message ?? ""));
/** What it can tell about accounts: next to nothing. The refusal may come only when an email is about to be sent, and none is sent to
 *  an address that already has a confirmed account; so at most it says that an address which cannot receive mail has no confirmed
 *  account, which such an address could not have got (confirming takes the email). */
export const ADDRESS_REFUSED = "That email address can't receive mail. Check it for a typo, or use another one.";

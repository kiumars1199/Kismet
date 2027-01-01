// What the account service's refusals mean, for the answers the sign-up and log-in routes give. No imports, so it can be tested alone.

/** The address itself was refused (Supabase's `email_address_invalid`: a domain that takes no mail, a shape it will not send to). */
export const addressRefused = (error: { code?: string; message?: string } | null | undefined): boolean =>
  !!error && (error.code === "email_address_invalid" || /email address .* is invalid/i.test(error.message ?? ""));
/** Says nothing about whether an account exists: the address is judged before that is looked at. */
export const ADDRESS_REFUSED = "That email address can't receive mail. Check it for a typo, or use another one.";

// What this browser remembers after its session is over, so the account wall (middleware.ts) picks Log in or Sign up. No personal data in either.
/** The session ended (signed out everywhere, a new password), until someone signs in here. */
export const ENDED_COOKIE = "me_ended";
/** The account was deleted here: Sign up, whatever ENDED_COOKIE says. */
export const DELETED_COOKIE = "me_deleted";

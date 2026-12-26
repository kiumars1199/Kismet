/** Set when this browser's sign-in ends, for as long as nobody signs in here: a session found ended (middleware.ts), or Sign out
 *  (app/api/auth/signout). The next page that needs an account then opens Log in, not "Create your free account". Holds no personal data. */
export const ENDED_COOKIE = "me_ended";

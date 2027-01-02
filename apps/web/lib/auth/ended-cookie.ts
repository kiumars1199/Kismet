/** Set when this browser's sign-in ends, for as long as nobody signs in here: a session found ended (middleware.ts), or Sign out
 *  (app/api/auth/signout). The next page that needs an account then opens Log in, not "Create your free account". Holds no personal data. */
export const ENDED_COOKIE = "me_ended";
/** The account was deleted here (app/api/account): the next such page opens Sign up, whatever ENDED_COOKIE says. */
export const DELETED_COOKIE = "me_deleted";

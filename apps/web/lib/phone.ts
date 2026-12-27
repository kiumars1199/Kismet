/** Is it surely a phone, by what its browser calls itself (the server's only clue)? Then a page can leave out the computer's layout from the start.
 *  Wrong or unknown is fine: the width decides as soon as the page runs. Tablets say no: an iPad is as wide as the table needs. */
export const isPhone = (userAgent: string | null | undefined): boolean => /iPhone|iPod|Android.+Mobile/.test(userAgent ?? "");

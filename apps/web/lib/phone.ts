// Is this request from a phone? For layout only: a page that has a wide table and phone cards sends a phone the cards alone.
// A wrong guess costs nothing but speed: the browser measures its own width and draws the right one (components/screener/useDesktop.tsx).
import { headers } from "next/headers";

/** iPhones and Android phones say so. iPads and Android tablets (no "Mobile") are wide, and get both. */
export const isPhone = (ua: string | null | undefined): boolean => !!ua && (/\b(iPhone|iPod)\b/.test(ua) || /\bAndroid\b.*\bMobile\b/.test(ua));

export const onPhone = async (): Promise<boolean> => isPhone((await headers()).get("user-agent"));

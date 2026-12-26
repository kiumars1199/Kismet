// The page a visitor is on, as the address bar shows it. usePathname() reads the internal page while a ready-made page is being
// made on the server: "/signed-out/signup" for /signup, "/index" for "/" (lib/static-routes.ts). In the browser it reads "/signup".
// Anything drawn from the raw value differs between the two, so React throws the server's page away and draws it again
// (error #418 on every plain /signup and /login load, Dec 23). Draw from this instead.
import { SIGNED_IN_PREFIX, SIGNED_OUT_PREFIX } from "./static-routes";

export function pagePath(pathname: string | null | undefined): string {
  const p = pathname ?? "";
  if (p === "/index") return "/";
  for (const prefix of [SIGNED_OUT_PREFIX, SIGNED_IN_PREFIX]) {
    if (p.startsWith(prefix + "/")) return p.slice(prefix.length);
  }
  return p;
}

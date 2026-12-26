// The plain /login a signed-out visitor opens (no ?next=, no error): the same for everyone, so it is ready-made and served from the
// edge. middleware.ts rewrites to here (lib/static-routes.ts routeFor); a direct request is a 404. Any other /login renders per request.
import { AuthPage } from "@/components/auth/AuthPage";

export { metadata } from "../../login/page";
export const dynamic = "force-static";
export const revalidate = 300;

export default function Page() {
  return <AuthPage mode="login" searchParams={Promise.resolve({})} />;
}

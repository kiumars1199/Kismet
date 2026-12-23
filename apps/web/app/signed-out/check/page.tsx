// The plain /check a signed-out visitor opens (no ?m=, no shared link): the same for everyone, so it is ready-made and served from the edge.
// middleware.ts rewrites to here (lib/static-routes.ts routeFor); a direct request is a 404. Any other /check renders per request.
import CheckPage from "../../check/page";

export { metadata } from "../../check/page";
export const dynamic = "force-static";
export const revalidate = 300;

export default function Page() {
  return <CheckPage searchParams={Promise.resolve({})} />;
}

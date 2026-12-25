// T-295: /results/all for a signed-in visitor (exact curves for paid tiers). middleware.ts rewrites to here
// (lib/static-routes.ts routeFor); a direct request is a 404. Same page, rendered per request.
export { default, metadata } from "../../../results/all/page";
export const dynamic = "force-dynamic";

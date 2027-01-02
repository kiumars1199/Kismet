// /disclaimer for a signed-in visitor: the same words inside their own header, tabs and footer (Jan 1). middleware.ts rewrites to here
// (lib/static-routes.ts routeFor); a direct request is a 404. Same page, rendered per request.
export { default, metadata } from "../../disclaimer/page";
export const dynamic = "force-dynamic";

// F10: web app manifest, served at /manifest.webmanifest (app/manifest.webmanifest/route.ts). With public/sw.js it makes Kismet installable (Chrome, Android)
// and addable to the Home Screen on iOS 16.4+, which web push needs. Icons are generated from app/icon.svg.
import type { MetadataRoute } from "next";
import { SITE_DESCRIPTION } from "@/lib/site";

export function manifest(): MetadataRoute.Manifest {
  return {
    name: "Kismet",
    short_name: "Kismet",
    description: SITE_DESCRIPTION,   // the one plain sentence the site's own pages use (it was the old "priced below their true win chance, after fees")
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#0A0D12",   // same as the page's theme-color meta (app/layout.tsx viewport)
    theme_color: "#0A0D12",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}

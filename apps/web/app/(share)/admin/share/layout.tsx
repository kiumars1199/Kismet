// /admin/share and /admin/share/qr (T-adm1). A route group outside app/admin, so the admin panel's heading and tab
// strip (app/admin/layout.tsx) don't wrap these phone-first screens (docs/design/ui-v2 AdminShare, AdminQR); the URL is
// still /admin/share. Same guard as /admin: requireAdmin() here and again in each page (layouts don't re-run on client
// navigation), so anyone else gets the site's normal 404. Never indexed.
import type { Metadata } from "next";
import localFont from "next/font/local";
import { requireAdmin } from "@/lib/admin/server";

// self-hosted (next/font/google failed to fetch in CI)
const interTight = localFont({ src: "../../../_fonts/InterTight-latin.woff2", weight: "600 800", variable: "--font-inter-tight", display: "swap" });

export const metadata: Metadata = {
  title: "Admin · Share",
  robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } },
};
export const dynamic = "force-dynamic";

export default async function ShareLayout({ children }: { children: React.ReactNode }) {
  await requireAdmin();
  return <div className={interTight.variable}>{children}</div>;
}

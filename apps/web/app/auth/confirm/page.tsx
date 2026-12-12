// One tap to finish an emailed sign-in link (audit, Dec 12). /auth/callback sends a token_hash link here; the button POSTs it back,
// same-origin only. Opening the link alone signs nobody in: a link made for someone else's account, or an email scanner, does nothing.
import { btnPrimary } from "@/components/kit/classes";
import { safeNext } from "@/lib/auth/server";

export const metadata = { title: "Finish signing in", robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const one = (k: string) => { const v = sp[k]; return typeof v === "string" ? v.slice(0, 512) : ""; };
  const tokenHash = one("token_hash");
  return (
    <section className="mx-auto flex max-w-xl flex-col items-start gap-4 py-16 md:py-24">
      <h1 className="text-[32px] font-bold leading-[1.05] tracking-[-0.02em] md:text-[40px]">Finish signing in</h1>
      {tokenHash ? (
        <>
          <p className="text-[15px] leading-relaxed text-muted">Tap the button to sign in to Kismet. If you didn&apos;t ask for this link, close this page.</p>
          <form method="post" action="/auth/callback">
            <input type="hidden" name="token_hash" value={tokenHash} />
            <input type="hidden" name="type" value={one("type")} />
            <input type="hidden" name="next" value={safeNext(one("next") || null)} />
            <button type="submit" className={btnPrimary} data-testid="confirm-sign-in">Sign in</button>
          </form>
        </>
      ) : (
        <p className="text-[15px] leading-relaxed text-muted">This link isn&apos;t complete. Ask for a new one from the log in page.</p>
      )}
    </section>
  );
}

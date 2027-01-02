// Invite friends (docs/design/ui-v2/Invite): five steps, your QR code, your link with Copy, and Share invite. The counter is the live
// one from /api/invite. Signed out: a sign-in link (there is no invite link without an account).
import { InviteScreen } from "@/components/share/InviteScreen";

export const metadata = { title: "Invite friends", robots: { index: false } };

export default function Page() {
  return (
    <div className="mx-auto flex w-full max-w-[440px] flex-col items-center gap-[18px] px-1 text-center">
      <h1 className="font-heading text-[28px] font-extrabold leading-[1.15]">Invite 5 friends.<br />Get a month of Premium free.</h1>
      <InviteScreen />
    </div>
  );
}

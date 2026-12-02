// Invite friends (docs/design/ui-v2/Invite): five steps, your QR code, your link, share. The counter is the live one from /api/invite.
import { InvitePanel } from "@/components/share/InvitePanel";

export const metadata = { title: "Invite friends", robots: { index: false } };

export default function Page() {
  return (
    <div className="mx-auto flex w-full max-w-[520px] flex-col gap-5">
      <h1 className="font-heading text-[28px] font-extrabold leading-tight">Invite 5 friends.<br />Get a month of Premium free.</h1>
      <div className="rounded-card border border-border bg-surface p-4">
        <InvitePanel />
      </div>
    </div>
  );
}

import { previewInvite } from "@assay/auth";
import { Button, Card } from "@assay/ui";
import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { ROLE_LABEL } from "../../../../lib/format";
import { getGlobalDb } from "../../../../lib/server/auth";
import { getSignedIn } from "../../../../lib/server/session";
import { AcceptInvite, SwitchAccount } from "./accept-invite";

// The token is in the URL: never send it to another site in a Referer header.
export const metadata: Metadata = { title: "Invitation", referrer: "no-referrer" };

type Props = { params: Promise<{ token: string }> };

export default async function InvitePage({ params }: Props) {
  const { token } = await params;
  const [preview, signedIn] = await Promise.all([previewInvite(getGlobalDb(), token), getSignedIn()]);
  const here = `/invite/${token}`;

  if (preview.status === "invalid") {
    return (
      <Panel title="This invite link isn't valid.">
        Check that you copied the whole link, or ask the person who invited you to send a new one.
      </Panel>
    );
  }
  if (preview.status === "used") {
    return (
      <Panel title="This invite has already been used." action={<Button asChild><Link href={`/${preview.orgSlug}`}>Open {preview.orgName}</Link></Button>}>
        If that was you, you&apos;re already a member. Otherwise ask {preview.orgName} for a new invite.
      </Panel>
    );
  }
  if (preview.status === "expired") {
    return <Panel title="This invite has expired.">Invites last 7 days. Ask someone at {preview.orgName} to send a new one.</Panel>;
  }

  const intro = (
    <>
      You&apos;ve been invited to join <span className="font-medium text-ink">{preview.orgName}</span> as{" "}
      <span className="font-medium text-ink">{ROLE_LABEL[preview.role]}</span>. The invite is for{" "}
      <span className="font-medium text-ink">{preview.email}</span>.
    </>
  );

  if (!signedIn) {
    return (
      <Panel
        title={`Join ${preview.orgName}`}
        action={
          <Button asChild variant="primary">
            <Link href={`/sign-in?next=${encodeURIComponent(here)}`}>Sign in to accept</Link>
          </Button>
        }
      >
        {intro} Sign in with that address to accept.
      </Panel>
    );
  }

  if (signedIn.user.email.toLowerCase() !== preview.email) {
    return (
      <Panel title="This invite is for a different account." action={<SwitchAccount next={here} />}>
        You&apos;re signed in as <span className="font-medium text-ink">{signedIn.user.email}</span>, but this invite is
        for <span className="font-medium text-ink">{preview.email}</span>. Sign out, then sign in with that address.
      </Panel>
    );
  }

  return (
    <Panel title={`Join ${preview.orgName}`} action={<AcceptInvite token={token} />}>
      {intro}
    </Panel>
  );
}

function Panel({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <Card className="flex flex-col gap-4 p-8">
      <h1 className="font-display text-display">{title}</h1>
      <p className="text-body text-ink-muted">{children}</p>
      {action ? <div className="flex flex-col gap-3">{action}</div> : null}
    </Card>
  );
}

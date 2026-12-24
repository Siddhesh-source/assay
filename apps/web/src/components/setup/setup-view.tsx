import { Alert, Button } from "@assay/ui";
import type { ConnectorScan } from "@assay/views";
import Link from "next/link";
import type { ReactNode } from "react";
import { AwsSteps } from "../integrations/aws-steps";
import { GitHubNoticeBanner, type GitHubNotice } from "../integrations/github-section";
import { GoogleNoticeBanner, type GoogleNotice } from "../integrations/google-section";
import type { IntegrationRow } from "../integrations/types";
import { ScanPanel } from "./scan-panel";
import { SetupStep, type StepState } from "./setup-step";

type Status = IntegrationRow["status"];
/** A system connected by redirect: whether this server offers it, and what is connected so far. */
export type RedirectSystem<N> = { configured: boolean; accounts: { name: string; status: Status }[]; notice: N };

type Props = {
  orgSlug: string;
  aws: IntegrationRow[];
  github: RedirectSystem<GitHubNotice>;
  google: RedirectSystem<GoogleNotice>;
  scan: ConnectorScan[];
};

/** Guided setup (TDD "Key screens → Onboarding"): three systems in one column, then the first scan live. */
export function SetupView({ orgSlug, aws, github, google, scan }: Props) {
  const ran = (kind: ConnectorScan["kind"]) => (scan.find((c) => c.kind === kind)?.ran ?? 0) > 0;
  const stateOf = (kind: ConnectorScan["kind"], statuses: Status[], configured = true): StepState => {
    if (statuses.includes("active")) return ran(kind) ? "done" : "scanning";
    if (!configured) return "unavailable";
    return statuses.some((s) => s === "error" || s === "revoked") ? "attention" : "todo";
  };
  const states = {
    aws: stateOf("aws", aws.map((a) => a.status)),
    github: stateOf("github", github.accounts.map((a) => a.status), github.configured),
    google: stateOf("google", google.accounts.map((a) => a.status), google.configured),
  };
  const connected = (["aws", "github", "google"] as const).filter((k) => states[k] === "done" || states[k] === "scanning");
  const connectedAws = aws.filter((a) => a.status === "active");

  return (
    <div className="mx-auto flex w-full max-w-180 flex-col gap-10">
      <header className="flex flex-col gap-2">
        <h1 className="font-display text-display">Connect your systems</h1>
        <p className="max-w-xl text-body text-ink-muted">
          Assay reads settings, never your customers&apos; data, and checks them against SOC 2. Connect these in any order; the first scan starts by itself.
        </p>
      </header>

      <ol aria-label="Systems to connect" className="border-t border-line">
        <SetupStep n={1} system="aws" title="AWS" reads="Sign-in protection, encryption, public storage, logging and backups, through a read-only role you create." state={states.aws}>
          {connectedAws.length > 0 ? (
            <Accounts names={connectedAws.map((a) => a.accountId)} />
          ) : (
            <AwsSteps orgSlug={orgSlug} resume={aws[0] ?? null} lettered />
          )}
        </SetupStep>

        <SetupStep n={2} system="github" title="GitHub" reads="Branch protection, reviews, 2FA and security alerts. Assay only opens a pull request after someone here approves a fix." state={states.github}>
          <GitHubNoticeBanner notice={github.notice} />
          <Redirect system={github} href={`/api/v1/orgs/${orgSlug}/integrations/github/install?from=setup`} label="Install the GitHub App" missing="GitHub isn't set up on this Assay server yet." />
        </SetupStep>

        <SetupStep n={3} system="google" title="Google Workspace" reads="2-step verification, admins and people who have left. A Workspace super admin connects it, read-only." state={states.google}>
          <GoogleNoticeBanner notice={google.notice} />
          <Redirect system={google} href={`/api/v1/orgs/${orgSlug}/integrations/google/start?from=setup`} label="Connect Google Workspace" missing="Google Workspace isn't set up on this Assay server yet." />
        </SetupStep>
      </ol>

      {connected.length > 0 ? <ScanPanel scan={scan} connected={[...connected]} /> : null}

      <nav aria-label="What's next" className="flex flex-wrap items-center gap-3">
        <Button asChild variant={connected.some(ran) ? "primary" : "secondary"}>
          <Link href={`/${orgSlug}/overview`}>{connected.length > 0 ? "See your readiness" : "Skip for now"}</Link>
        </Button>
        <Button asChild variant="ghost">
          <Link href={`/${orgSlug}/settings/members`}>Invite your team</Link>
        </Button>
      </nav>
    </div>
  );
}

function Accounts({ names }: { names: string[] }): ReactNode {
  return (
    <p className="text-body">
      Assay can read <span className="font-mono text-mono">{names.join(", ")}</span>.
    </p>
  );
}

function Redirect<N>({ system, href, label, missing }: { system: RedirectSystem<N>; href: string; label: string; missing: string }): ReactNode {
  const active = system.accounts.filter((a) => a.status === "active");
  if (active.length > 0) return <Accounts names={active.map((a) => a.name)} />;
  if (!system.configured) return <Alert tone="info">{missing}</Alert>;
  return (
    <div>
      {/* A plain link: the route redirects to another site. */}
      <Button asChild>
        <a href={href}>{label}</a>
      </Button>
    </div>
  );
}

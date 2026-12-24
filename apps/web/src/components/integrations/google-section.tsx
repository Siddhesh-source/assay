import { Alert, Badge, Button, SettingsSection, type BadgeTone } from "@assay/ui";
import { SystemMark } from "../system-mark";
import { DepartedEditor } from "./departed-editor";

export type GoogleWorkspace = { id: string; customerId: string; status: "pending" | "active" | "error" | "revoked"; departedCount: number | null };
export type GoogleNotice = { kind: "connected" } | { kind: "error"; code: string } | null;

type Props = { orgSlug: string; canConnect: boolean; configured: boolean; workspaces: GoogleWorkspace[]; notice: GoogleNotice };

const STATUS: Record<GoogleWorkspace["status"], { label: string; tone: BadgeTone }> = {
  pending: { label: "Pending", tone: "neutral" },
  active: { label: "Connected", tone: "pass" },
  error: { label: "Reconnect needed", tone: "critical" },
  revoked: { label: "Disconnected", tone: "neutral" },
};

const ERRORS: Record<string, string> = {
  integration_claimed: "That Google Workspace is already connected to another Assay organisation.",
  declined: "Google consent was cancelled, so nothing was connected.",
  forbidden: "Your role here can't connect integrations.",
};

export function GoogleNoticeBanner({ notice }: { notice: GoogleNotice }) {
  if (!notice) return null;
  if (notice.kind === "connected") return <Alert tone="success">Google Workspace is connected. The first scan has started.</Alert>;
  return <Alert tone="critical">{ERRORS[notice.code] ?? "Google Workspace didn't finish connecting. Try again from here."}</Alert>;
}

export function GoogleSection({ orgSlug, canConnect, configured, workspaces, notice }: Props) {
  const connect =
    canConnect && configured ? (
      <Button asChild size="sm">
        <a href={`/api/v1/orgs/${orgSlug}/integrations/google/start`}>{workspaces.length === 0 ? "Connect Google Workspace" : "Reconnect"}</a>
      </Button>
    ) : null;

  return (
    <SettingsSection id="google-heading" mark={<SystemMark system="google" className="size-10" />} title="Google Workspace" description="2-step verification, admins and people who have left." actions={connect}>
      <GoogleNoticeBanner notice={notice} />
      {workspaces.length === 0 ? (
        <p className="text-body text-ink-muted">
            {!configured
              ? "Google Workspace isn't set up on this Assay server yet."
              : canConnect
                ? "A Workspace super admin connects Assay with read-only access to users and sign-in logs, to test 2-step verification, admins and offboarding."
                : "No Google Workspace yet. An owner or admin can connect it."}
          </p>
      ) : (
        workspaces.map((w) => (
          <div key={w.id} className="flex flex-col gap-4" data-testid={`google-${w.customerId}`}>
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-mono text-mono">{w.customerId}</span>
              <Badge tone={STATUS[w.status].tone}>{STATUS[w.status].label}</Badge>
            </div>
            {canConnect ? (
              <DepartedEditor orgSlug={orgSlug} integrationId={w.id} savedCount={w.departedCount} />
            ) : (
              <p className="text-body text-ink-muted">
                {w.departedCount === null ? "No departed list yet." : `${w.departedCount} departed ${w.departedCount === 1 ? "person is" : "people are"} on the list.`}
              </p>
            )}
          </div>
        ))
      )}
    </SettingsSection>
  );
}

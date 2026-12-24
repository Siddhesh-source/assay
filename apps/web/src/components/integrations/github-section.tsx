import { Alert, Badge, Button, Card, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, type BadgeTone } from "@assay/ui";
import { IacFoldersEditor } from "./iac-folders-editor";

export type GitHubInstall = { id: string; account: string; status: "pending" | "active" | "error" | "revoked"; iacFolders: Record<string, string[]> };
export type GitHubNotice = { kind: "connected" | "requested" } | { kind: "error"; code: string } | null;

type Props = { orgSlug: string; canConnect: boolean; configured: boolean; installs: GitHubInstall[]; notice: GitHubNotice };

const STATUS: Record<GitHubInstall["status"], { label: string; tone: BadgeTone }> = {
  pending: { label: "Pending", tone: "neutral" },
  active: { label: "Connected", tone: "pass" },
  error: { label: "Can't connect", tone: "critical" },
  revoked: { label: "Uninstalled", tone: "neutral" },
};

const ERRORS: Record<string, string> = {
  integration_claimed: "That GitHub installation is already connected to another Assay organisation.",
  forbidden: "Your GitHub account can't access that installation, or your role here can't connect integrations.",
};

export function GitHubNoticeBanner({ notice }: { notice: GitHubNotice }) {
  if (!notice) return null;
  if (notice.kind === "error") return <Alert tone="critical">{ERRORS[notice.code] ?? "GitHub didn't finish connecting. Try again from here."}</Alert>;
  if (notice.kind === "connected") return <Alert tone="success">GitHub is connected. The first scan has started.</Alert>;
  return <Alert tone="info">Install requested. A GitHub organisation owner needs to approve it, then it connects here.</Alert>;
}

export function GitHubSection({ orgSlug, canConnect, configured, installs, notice }: Props) {
  const install = canConnect && configured ? (
    <Button asChild variant={installs.length === 0 ? "primary" : "secondary"} size="sm">
      <a href={`/api/v1/orgs/${orgSlug}/integrations/github/install`}>{installs.length === 0 ? "Install GitHub App" : "Add GitHub organisation"}</a>
    </Button>
  ) : null;

  return (
    <section aria-labelledby="github-heading" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="github-heading" className="text-h2 font-semibold">
          GitHub
        </h2>
        {installs.length > 0 ? install : null}
      </div>
      <GitHubNoticeBanner notice={notice} />
      {installs.length === 0 ? (
        <Card className="flex flex-col items-center gap-4 px-6 py-8 text-center">
          <p className="text-body text-ink-muted">
            {!configured
              ? "GitHub isn't set up on this Assay server yet."
              : canConnect
                ? "Install the Assay GitHub App on your organisation to test branch protection, reviews, 2FA and alerts. It reads settings and history, and only opens a pull request when someone here approves a fix."
                : "No GitHub organisation yet. An owner or admin can install the GitHub App."}
          </p>
          {install}
        </Card>
      ) : (
        <Card>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Account</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {installs.map((i) => (
                <TableRow key={i.id} data-testid={`github-${i.account}`}>
                  <TableCell className="font-mono text-mono">{i.account}</TableCell>
                  <TableCell>
                    <Badge tone={STATUS[i.status].tone}>{STATUS[i.status].label}</Badge>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}
      {canConnect
        ? installs
            .filter((i) => i.status === "active")
            .map((i) => (
              <Card key={i.id} className="flex flex-col gap-2 p-4">
                <h3 className="text-dense font-medium">
                  Fix folders · <span className="font-mono text-mono">{i.account}</span>
                </h3>
                <IacFoldersEditor orgSlug={orgSlug} integrationId={i.id} folders={i.iacFolders} />
              </Card>
            ))
        : null}
    </section>
  );
}

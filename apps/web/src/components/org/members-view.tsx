"use client";

import { canManageMember } from "@assay/auth/roles";
import { Badge, Button, PageHeader, Section, Table, TableBody, TableCell, TableFrame, TableHead, TableHeader, TableRow } from "@assay/ui";
import { useState } from "react";
import { formatDate, ROLE_LABEL } from "../../lib/format";
import { InviteDrawer } from "./invite-drawer";
import { MemberDrawer } from "./member-drawer";
import type { InviteRow, MemberRow, Viewer } from "./types";

type Props = { orgSlug: string; orgName: string; viewer: Viewer; members: MemberRow[]; invites: InviteRow[] };

export function MembersView({ orgSlug, orgName, viewer, members, invites }: Props) {
  const [editing, setEditing] = useState<MemberRow | null>(null);

  return (
    <div className="flex flex-col gap-10">
      <PageHeader
        title="Members"
        description={`${members.length === 1 ? "1 person has" : `${members.length} people have`} access to ${orgName}.`}
        actions={viewer.canManage ? <InviteDrawer orgSlug={orgSlug} viewerRole={viewer.role} /> : null}
      />

      <section aria-labelledby="members-heading" className="flex flex-col gap-3">
        <h2 id="members-heading" className="sr-only">
          People
        </h2>
        <TableFrame>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Person</TableHead>
                <TableHead>Role</TableHead>
                <TableHead className="max-md:hidden">Access ends</TableHead>
                <TableHead className="max-md:hidden">Joined</TableHead>
                {viewer.canManage ? <TableHead className="w-0"><span className="sr-only">Actions</span></TableHead> : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {members.map((m) => {
                const manageable = viewer.canManage && canManageMember(viewer.role, m.role);
                return (
                  <TableRow key={m.userId} data-testid={`member-${m.email}`}>
                    <TableCell className="max-md:w-full max-md:max-w-0">
                      <span className="font-medium max-md:block max-md:truncate">{m.name || m.email}</span>
                      {m.userId === viewer.userId ? <span className="whitespace-nowrap text-ink-muted md:ml-2">(you)</span> : null}
                      {m.name ? <span className="block truncate text-ink-muted">{m.email}</span> : null}
                    </TableCell>
                    <TableCell>
                      <Badge>{ROLE_LABEL[m.role]}</Badge>
                    </TableCell>
                    <TableCell className="text-ink-muted max-md:hidden">{m.role === "auditor" ? formatDate(m.accessExpiresAt) : "—"}</TableCell>
                    <TableCell className="text-ink-muted max-md:hidden">{formatDate(m.joinedAt)}</TableCell>
                    {viewer.canManage ? (
                      <TableCell className="text-right">
                        {manageable ? (
                          <Button variant="ghost" size="sm" onClick={() => setEditing(m)} aria-label={`Manage ${m.email}`}>
                            Manage
                          </Button>
                        ) : null}
                      </TableCell>
                    ) : null}
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </TableFrame>
      </section>

      {viewer.canManage ? (
        <Section id="invites-heading" title="Pending invites">
          {invites.length === 0 ? (
            <p className="rounded-card border border-line bg-surface px-5 py-6 text-body text-ink-muted shadow-panel">No pending invites. People you invite show up here until they accept.</p>
          ) : (
            <TableFrame>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Email</TableHead>
                    <TableHead>Role</TableHead>
                    <TableHead className="max-md:hidden">Access ends</TableHead>
                    <TableHead>Link expires</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {invites.map((i) => (
                    <TableRow key={i.id} data-testid={`invite-${i.email}`}>
                      <TableCell>{i.email}</TableCell>
                      <TableCell>
                        <Badge>{ROLE_LABEL[i.role]}</Badge>
                      </TableCell>
                      <TableCell className="text-ink-muted max-md:hidden">{i.role === "auditor" ? formatDate(i.accessExpiresAt) : "—"}</TableCell>
                      <TableCell className="text-ink-muted">{formatDate(i.expiresAt)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableFrame>
          )}
        </Section>
      ) : null}

      <MemberDrawer orgSlug={orgSlug} viewer={viewer} member={editing} onClose={() => setEditing(null)} />
    </div>
  );
}

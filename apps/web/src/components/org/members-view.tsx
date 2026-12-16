"use client";

import { canManageMember } from "@assay/auth/roles";
import { Badge, Button, Card, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@assay/ui";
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
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-2">
          <h1 className="text-h1 font-semibold">Members</h1>
          <p className="text-body text-ink-muted">
            {members.length === 1 ? "1 person has" : `${members.length} people have`} access to {orgName}.
          </p>
        </div>
        {viewer.canManage ? <InviteDrawer orgSlug={orgSlug} viewerRole={viewer.role} /> : null}
      </div>

      <section aria-labelledby="members-heading" className="flex flex-col gap-3">
        <h2 id="members-heading" className="sr-only">
          People
        </h2>
        <Card>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Person</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>Access ends</TableHead>
                <TableHead>Joined</TableHead>
                {viewer.canManage ? <TableHead className="w-0"><span className="sr-only">Actions</span></TableHead> : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {members.map((m) => {
                const manageable = viewer.canManage && canManageMember(viewer.role, m.role);
                return (
                  <TableRow key={m.userId} data-testid={`member-${m.email}`}>
                    <TableCell>
                      <span className="font-medium">{m.name || m.email}</span>
                      {m.userId === viewer.userId ? <span className="ml-2 text-ink-muted">(you)</span> : null}
                      {m.name ? <span className="ml-2 text-ink-muted">{m.email}</span> : null}
                    </TableCell>
                    <TableCell>
                      <Badge>{ROLE_LABEL[m.role]}</Badge>
                    </TableCell>
                    <TableCell className="text-ink-muted">{m.role === "auditor" ? formatDate(m.accessExpiresAt) : "—"}</TableCell>
                    <TableCell className="text-ink-muted">{formatDate(m.joinedAt)}</TableCell>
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
        </Card>
      </section>

      {viewer.canManage ? (
        <section aria-labelledby="invites-heading" className="flex flex-col gap-3">
          <h2 id="invites-heading" className="text-h2 font-semibold">
            Pending invites
          </h2>
          {invites.length === 0 ? (
            <Card className="px-6 py-8 text-center">
              <p className="text-body text-ink-muted">No pending invites. People you invite show up here until they accept.</p>
            </Card>
          ) : (
            <Card>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Email</TableHead>
                    <TableHead>Role</TableHead>
                    <TableHead>Access ends</TableHead>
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
                      <TableCell className="text-ink-muted">{i.role === "auditor" ? formatDate(i.accessExpiresAt) : "—"}</TableCell>
                      <TableCell className="text-ink-muted">{formatDate(i.expiresAt)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Card>
          )}
        </section>
      ) : null}

      <MemberDrawer orgSlug={orgSlug} viewer={viewer} member={editing} onClose={() => setEditing(null)} />
    </div>
  );
}

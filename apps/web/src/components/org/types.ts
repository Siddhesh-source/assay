import type { Role } from "@assay/auth/roles";

export type MemberRow = {
  userId: string;
  name: string;
  email: string;
  role: Role;
  accessExpiresAt: string | null;
  joinedAt: Date | string;
};

export type InviteRow = { id: string; email: string; role: Role; expiresAt: string; accessExpiresAt: string | null };

export type Viewer = { userId: string; role: Role; canManage: boolean };

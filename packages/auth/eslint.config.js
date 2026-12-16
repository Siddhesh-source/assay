import base from "@assay/config/eslint/base";
import { appImportPatterns } from "@assay/config/eslint/rules";

export default [
  ...base,
  {
    // Better Auth's adapter needs a pool for users, sessions, accounts and verifications (no org_id).
    // The only file outside packages/db allowed the raw client. It connects as app_user, so RLS still applies.
    files: ["src/server.ts"],
    rules: { "no-restricted-imports": ["error", { patterns: appImportPatterns }] },
  },
];

# Assay

AI-native SOC 2 readiness: detect, record, fix and re-test. The build spec is
[docs/tdd.md](docs/tdd.md); agent rules are in [AGENTS.md](AGENTS.md).
The spec uses the working name *Tripwire*; see [0002](docs/decisions/0002-name.md).

```sh
pnpm install
pnpm dev          # apps/web on http://localhost:3000, design system at /design
pnpm worker       # apps/worker
pnpm seed:demo    # demo organisation; database setup in docs/setup/local-database.md
pnpm check        # lint, typecheck, test across every workspace
pnpm --filter @assay/ai evals   # score the agents; re-recording in docs/setup/evals.md
```

| Path | What |
| --- | --- |
| `apps/web` | Next.js App Router: UI, route handlers, auth |
| `apps/worker` | Node service: queue consumers (T5) |
| `packages/ui` | `tokens.css` and primitives: Button, Badge, Kbd, Table, Drawer, Tooltip, HashChip, Ring |
| `packages/config` | Shared tsconfig, ESLint configs, Tailwind preset |
| `packages/{db,ledger,connectors,controls,ai}` | Package boundaries; built in later tickets |
| `packages/{documents,views}` | Policies and questionnaires; what the screens read |
| `packages/alerts` | The Slack channel, its messages and delivery ([setup](docs/setup/slack.md)) |
| `packages/trust` | The public trust page and report requests |
| `infra/` | Customer IAM role and platform Terraform |
| `docs/decisions/` | One file per architecture decision |

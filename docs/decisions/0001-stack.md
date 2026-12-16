# 0001: Stack and pinned versions

Date: 2026-12-16 · Status: accepted · Ticket: T1

The TDD asks for the latest stable major of each tool on day one, recorded here.
Versions are pinned once in the `catalog:` of `pnpm-workspace.yaml`.

| Tool | Version | Note |
| --- | --- | --- |
| Node | 24 LTS in CI (`.nvmrc`), `>=22.12` locally | |
| pnpm | 10.26.2 | `packageManager` field |
| Turborepo | 2.11.16 | |
| TypeScript | **6.0.3** | Not 7.x. See "Deviations". |
| Next.js | 16.5.2 | App Router, Turbopack |
| React | 19.3.1 | |
| Tailwind CSS | 4.3.5 | CSS-first config |
| Radix | `radix-ui` 1.8.4 | Umbrella package |
| ESLint | **9.39.5** | Not 10.x. See "Deviations". |
| typescript-eslint | 8.76.0 | |
| Vitest | 5.1.2 (Vite 8.4.4) | |
| jsdom | **29.1.1** | Not 31.x. See "Deviations". |
| tsx | 4.23.16 | Worker runtime |
| lucide-react | 1.93.0 | TDD icon set |

## Deviations from "latest major"

- **TypeScript 6.0, not 7.0.** TypeScript 7 is the native (Go) compiler.
  typescript-eslint 8.76 declares `typescript <6.1` and its TS 7 path is still
  in beta. Revisit when typescript-eslint supports TS 7 stable.
- **ESLint 9, not 10.** eslint-config-next 16.5 bundles eslint-plugin-react,
  -import and -jsx-a11y, which cap ESLint at `^9`. Revisit with the next
  eslint-config-next major.
- **jsdom 29, not 31.** jsdom 30+ requires Node `^22.22.2 || ^24.15`. Pinned to
  the newest release that runs on any Node `>=22.13`. Move up once every dev
  machine is on Node 24.

## Choices made in T1

- **Tailwind "preset" is a CSS file**, `packages/config/tailwind/preset.css`.
  Tailwind v4 has no JS presets. It maps `tokens.css` variables through
  `@theme inline` and clears the default palette (`--color-*: initial`), so app code
  can only use token colours.
- **Token names avoid Tailwind namespaces** (`--bg`, `--shape-card`,
  `--motion-settle-easing`) so the preset can alias them without cycles.
- **`on-accent` token added.** It is the text colour on accent fills: #FFFFFF
  light and #0E0E0C dark. Both pass AA (7.5:1 and 6.4:1). It is derived from
  existing TDD values.
- **The `settle` spring** (stiffness 300, damping 30) is sampled into a CSS
  `linear()` easing over 320 ms. `moment` (900 ms) is left for the first
  signature-moment ticket.
- **`ThemeScope`** pins a subtree to a theme and makes Drawer and Tooltip
  portal into it. Without it, overlays opened inside a dark panel would render
  in the page theme.
- **Internal packages ship TypeScript source.** There is no build step, and
  `apps/web` lists them in `transpilePackages`.
- **Lint enforces the TDD rules.** The rules are: packages never import from
  apps; connectors never import `@assay/ai`; no `any`; no
  `dangerouslySetInnerHTML`; no hex colours in `apps/web`.

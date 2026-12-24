import {
  Badge,
  Button,
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerTrigger,
  HashChip,
  Kbd,
  Proof,
  Ring,
  SeverityDot,
  Sparkline,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  ThemeScope,
  Tooltip,
  UnifiedDiff,
  type BadgeTone,
  type Theme,
} from "@assay/ui";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { RingDemo } from "./ring-demo";

export const metadata: Metadata = {
  title: "Design system",
  robots: { index: false, follow: false },
};

const THEMES: readonly Theme[] = ["light", "dark"];

// Static class names so Tailwind can see every swatch.
const SWATCHES = [
  { token: "rail", className: "bg-rail" },
  { token: "bg", className: "bg-bg" },
  { token: "surface", className: "bg-surface" },
  { token: "band", className: "bg-band" },
  { token: "ink", className: "bg-ink" },
  { token: "ink-muted", className: "bg-ink-muted" },
  { token: "line", className: "bg-line" },
  { token: "line-strong", className: "bg-line-strong" },
  { token: "accent", className: "bg-accent" },
  { token: "pass", className: "bg-pass" },
  { token: "warn", className: "bg-warn" },
  { token: "critical", className: "bg-critical" },
  { token: "stone", className: "bg-stone" },
  { token: "metal", className: "bg-metal" },
] as const;

const BADGES: ReadonlyArray<{ tone: BadgeTone; label: string }> = [
  { tone: "neutral", label: "Not started" },
  { tone: "accent", label: "In review" },
  { tone: "pass", label: "Passing" },
  { tone: "warn", label: "Expires in 6 days" },
  { tone: "critical", label: "Critical" },
];

const FINDINGS = [
  {
    id: "f-1",
    tone: "critical" as const,
    severity: "Critical",
    title: "Two people can push to main without review",
    criteria: "CC8.1",
    resource: "acme/infra",
    age: 3,
    hash: "9f2c4e1ab37d0c55e8a1f6b2d94c7e03a5b8f1c2d3e4f5a6b7c8d9e0f1a2b3c4",
  },
  {
    id: "f-2",
    tone: "neutral" as const,
    severity: "Medium",
    title: "CloudTrail log file validation is off",
    criteria: "CC7.2",
    resource: "arn:aws:cloudtrail:eu-west-1:…:trail/main",
    age: 12,
    hash: "41d07be2c9a85f3346e1b0d7a2c4f9e8b6d5a3c1e0f2b4d6a8c0e2f4a6b8d0e2",
  },
  {
    id: "f-3",
    tone: "warn" as const,
    severity: "Accepted",
    title: "Contractor account has no MFA",
    criteria: "CC6.1",
    resource: "jo@acme.dev",
    age: 41,
    hash: "c0ffee5e7a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293d00d",
  },
] as const;

export default function DesignPage() {
  return (
    <main className="min-h-dvh bg-bg text-ink">
      <header className="border-b border-line px-8 py-10">
        <p className="font-mono text-mono text-ink-muted">packages/ui</p>
        <h1 className="mt-2 font-display text-display">Assay design system</h1>
        <p className="mt-2 max-w-160 text-body text-ink-muted">
          Every primitive, in light and dark. Values come from tokens.css: change a token there, never a component.
        </p>
      </header>
      <div className="grid xl:grid-cols-2">
        {THEMES.map((theme) => (
          <ThemeScope
            key={theme}
            theme={theme}
            role="region"
            aria-label={`${theme} theme`}
            className="flex flex-col gap-10 px-8 py-10 xl:even:border-l xl:even:border-line"
          >
            <p className="text-h2">{theme === "light" ? "Light" : "Dark"}</p>
            <Showcase />
          </ThemeScope>
        ))}
      </div>
    </main>
  );
}

function Showcase() {
  return (
    <>
      <Section title="Type">
        <div className="flex flex-col gap-3">
          <p className="font-display text-figure tabular-nums">5/8</p>
          <p className="font-display text-display">Bucket can be made public</p>
          <p className="font-display text-h1">3 of 8 checks need work</p>
          <p className="text-title">Database storage isn&apos;t encrypted</p>
          <p className="text-h2">Also waiting on you</p>
          <p className="text-body">Your last scan was 12 minutes ago. 17 of 20 controls are passing.</p>
          <p className="text-dense text-ink-muted">Dense 13/18 for tables and notes</p>
          <p className="font-mono text-mono text-ink-muted">arn:aws:iam::123456789012:role/AssayReadOnly</p>
        </div>
      </Section>

      <Section title="Colour">
        <ul className="grid grid-cols-3 gap-3 sm:grid-cols-5">
          {SWATCHES.map((swatch) => (
            <li key={swatch.token} className="flex flex-col gap-1.5">
              <span className={`h-10 rounded-control border border-line ${swatch.className}`} />
              <span className="font-mono text-mono text-ink-muted">{swatch.token}</span>
            </li>
          ))}
        </ul>
      </Section>

      <Section title="Button">
        <div className="flex flex-col gap-3">
          {(["md", "sm"] as const).map((size) => (
            <div key={size} className="flex flex-wrap items-center gap-2">
              <Button variant="primary" size={size}>
                Approve fix
              </Button>
              <Button variant="secondary" size={size}>
                Run a scan now
              </Button>
              <Button variant="ghost" size={size}>
                Discard
              </Button>
              <Button variant="secondary" size={size} disabled>
                Disabled
              </Button>
            </div>
          ))}
        </div>
      </Section>

      <Section title="Badge">
        <div className="flex flex-wrap items-center gap-2">
          {BADGES.map((badge) => (
            <Badge key={badge.tone} tone={badge.tone}>
              {badge.label}
            </Badge>
          ))}
        </div>
      </Section>

      <Section title="Proof">
        <Proof className="rounded-card p-5">
          <UnifiedDiff
            label="Example change"
            rows={[
              { kind: "row", left: { no: 5, text: "block_public_acls = false", kind: "del" }, right: { no: 5, text: "block_public_acls = true", kind: "add" } },
              { kind: "row", left: null, right: { no: 6, text: "block_public_policy = true", kind: "add" } },
            ]}
          />
        </Proof>
      </Section>

      <Section title="Kbd">
        <dl className="flex flex-wrap items-center gap-x-6 gap-y-2 text-dense text-ink-muted">
          <div className="flex items-center gap-2">
            <dt>
              <Kbd>⌘K</Kbd>
            </dt>
            <dd>Command bar</dd>
          </div>
          <div className="flex items-center gap-2">
            <dt className="flex gap-1">
              <Kbd>j</Kbd>
              <Kbd>k</Kbd>
            </dt>
            <dd>Next and previous finding</dd>
          </div>
          <div className="flex items-center gap-2">
            <dt>
              <Kbd>f</Kbd>
            </dt>
            <dd>Draft a fix</dd>
          </div>
        </dl>
      </Section>

      <Section title="Tooltip">
        <div className="flex items-center gap-2">
          <Tooltip content="Re-runs all 20 tests against live config">
            <Button size="sm">Hover or focus me</Button>
          </Tooltip>
          <Tooltip content="Evidence #4,812 · appended 09:14 UTC" side="right">
            <Button size="sm" variant="ghost">
              Right side
            </Button>
          </Tooltip>
        </div>
      </Section>

      <Section title="HashChip">
        <div className="flex flex-wrap items-center gap-3">
          <HashChip hash={FINDINGS[0].hash} label="evidence hash" />
          <HashChip hash={FINDINGS[1].hash} label="evidence hash" href="#evidence-4812" />
          <span className="text-dense text-ink-muted">Click to copy the full hash.</span>
        </div>
      </Section>

      <Section title="Ring">
        <div className="flex flex-wrap items-center gap-8">
          <RingDemo />
          <div className="flex items-center gap-4">
            <Ring value={100} label="CC6 passing" tone="pass" />
            <Ring value={62} label="CC7 passing" tone="warn" />
            <Ring value={18} label="CC8 passing" tone="critical" />
            <Ring value={0} label="Not started" tone="ink" />
          </div>
        </div>
      </Section>

      <Section title="Sparkline">
        <div className="flex flex-wrap items-center gap-8">
          <Sparkline label="Access passing, last 14 days" values={[null, null, 0.5, 0.5, 0.6, 0.6, 0.6, 0.7, 0.7, 0.8, 0.8, 0.9, 1, 1]} />
          <Sparkline label="Monitoring passing, last 14 days" values={[1, 1, 1, 1, 0.5, 0.5, null, null, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5]} />
          <Sparkline label="Change management passing, last 14 days" values={Array<null>(14).fill(null)} />
        </div>
      </Section>

      <Section title="Severity">
        <div className="flex flex-wrap items-center gap-6 text-body">
          {(["critical", "high", "medium", "low"] as const).map((s) => (
            <span key={s} className="inline-flex items-center gap-2">
              <SeverityDot severity={s} />
              <span className="capitalize">{s}</span>
            </span>
          ))}
        </div>
      </Section>

      <Section title="Table">
        <div className="rounded-card border border-line bg-surface">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Severity</TableHead>
                <TableHead>Finding</TableHead>
                <TableHead>Resource</TableHead>
                <TableHead numeric>Age (days)</TableHead>
                <TableHead>Evidence</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {FINDINGS.map((finding, index) => (
                <TableRow key={finding.id} selected={index === 0}>
                  <TableCell>
                    <Badge tone={finding.tone}>{finding.severity}</Badge>
                  </TableCell>
                  <TableCell>
                    <span className="block">{finding.title}</span>
                    <span className="block text-ink-muted">{finding.criteria}</span>
                  </TableCell>
                  <TableCell className="max-w-48 truncate font-mono text-mono text-ink-muted">{finding.resource}</TableCell>
                  <TableCell numeric>{finding.age}</TableCell>
                  <TableCell>
                    <HashChip hash={finding.hash} label="evidence hash" />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
            <TableCaption className="px-3 pb-3">3 open findings · tabular figures, 13/18 rows</TableCaption>
          </Table>
        </div>
      </Section>

      <Section title="Drawer">
        <Drawer>
          <div>
            <DrawerTrigger asChild>
              <Button>Open finding</Button>
            </DrawerTrigger>
          </div>
          <DrawerContent
            title="Two people can push to main without review"
            description="CC8.1 · acme/infra · found 3 days ago"
            footer={
              <>
                <DrawerClose asChild>
                  <Button variant="ghost">Close</Button>
                </DrawerClose>
                <Button variant="primary">Draft a fix</Button>
              </>
            }
          >
            <div className="flex flex-col gap-4">
              <p>
                Branch protection on <span className="font-mono text-mono">main</span> allows direct pushes from two
                maintainers. Any change can reach production without a second pair of eyes.
              </p>
              <div className="flex items-center gap-2 text-dense text-ink-muted">
                Evidence <HashChip hash={FINDINGS[0].hash} label="evidence hash" />
              </div>
            </div>
          </DrawerContent>
        </Drawer>
      </Section>
    </>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-dense font-medium text-ink-muted">{title}</h2>
      {children}
    </section>
  );
}

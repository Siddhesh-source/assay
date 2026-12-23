import type { EvalResult } from "@assay/ai/eval-results";
import { Badge, Card, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@assay/ui";
import Link from "next/link";

const NAMES: Record<EvalResult["set"], string> = {
  explain: "Explainer",
  remediate: "Remediation",
  policy: "Policy",
  questionnaire: "Questionnaire",
  injection: "Injection",
};

/** "agent.policy@3+style@1 agent.check@2+style@1": each prompt and shared skill once, one per line. */
const versions = (v: string) => (v.includes("@") ? [...new Set(v.split(/[ +]/))] : [`version ${v}`]);

export function EvalsView({ results }: { results: EvalResult[] }) {
  return (
    <div className="flex flex-col gap-10">
      <div className="flex flex-col gap-2">
        <Link href="/ops" className="text-body text-ink-muted underline underline-offset-2">
          Ops
        </Link>
        <h1 className="text-h1 font-semibold">Agent evals</h1>
        <p className="text-body text-ink-muted">Each live run against a real model, newest first. Compare runs before changing a model or a prompt.</p>
      </div>
      {results.length === 0 ? (
        <Card className="px-6 py-8 text-center">
          <p className="text-body text-ink-muted">No eval runs yet. Run one with --live to see its score here.</p>
        </Card>
      ) : (
        <Card>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Set</TableHead>
                <TableHead>Date</TableHead>
                <TableHead>Model</TableHead>
                <TableHead>Prompt</TableHead>
                <TableHead numeric>Cases</TableHead>
                <TableHead>Score</TableHead>
                <TableHead>Bar</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {results.map((r) => (
                <TableRow key={`${r.date}-${r.set}`} data-testid={`eval-${r.date}-${r.set}`}>
                  <TableCell className="font-medium">{NAMES[r.set]}</TableCell>
                  <TableCell className="whitespace-nowrap text-ink-muted">{r.date}</TableCell>
                  <TableCell className="font-mono text-mono whitespace-nowrap">{r.model}</TableCell>
                  <TableCell className="py-2 font-mono text-mono text-ink-muted">
                    {versions(r.promptVersion).map((v) => (
                      <span key={v} className="block whitespace-nowrap">
                        {v}
                      </span>
                    ))}
                  </TableCell>
                  <TableCell numeric>{r.cases}</TableCell>
                  <TableCell className="py-2">
                    {r.scores.map((s) => (
                      <span key={s.label} className="block whitespace-nowrap">
                        {s.label}: {s.value} <span className="text-ink-muted">(bar {s.bar})</span>
                      </span>
                    ))}
                  </TableCell>
                  <TableCell>
                    <Badge tone={r.passed ? "pass" : "critical"}>{r.passed ? "Met" : "Missed"}</Badge>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}
    </div>
  );
}

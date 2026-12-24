import { Badge, EmptyState, Table, TableBody, TableCell, TableFrame, TableHead, TableHeader, TableRow } from "@assay/ui";
import type { QuestionnaireRow } from "@assay/views";
import Link from "next/link";
import { formatDate } from "../../lib/format";
import { progressOf } from "./status";

export function QuestionnairesView({ orgSlug, questionnaires, canCreate }: { orgSlug: string; questionnaires: QuestionnaireRow[]; canCreate: boolean }) {
  if (questionnaires.length === 0) {
    return (
      <EmptyState title="No questionnaires yet.">{canCreate ? "Paste a buyer's questions above. Answers cite your approved policies and test results; anything they don't settle comes to you." : "An owner or admin starts one from a buyer's questions."}</EmptyState>
    );
  }
  return (
    <TableFrame>
      <Table aria-label="Questionnaires">
        <TableHeader>
          <TableRow>
            <TableHead>Questionnaire</TableHead>
            <TableHead numeric className="w-28 max-sm:hidden">
              Questions
            </TableHead>
            <TableHead className="w-44">Status</TableHead>
            <TableHead numeric className="w-32 max-sm:hidden">
              Started
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {questionnaires.map((q) => {
            const p = progressOf(q);
            return (
              <TableRow key={q.id}>
                <TableCell className="w-full max-w-0">
                  <Link href={`/${orgSlug}/questionnaires/${q.id}`} className="block truncate text-body font-medium underline-offset-4 hover:underline">
                    {q.title}
                  </Link>
                </TableCell>
                <TableCell numeric className="max-sm:hidden">
                  {q.total}
                </TableCell>
                <TableCell>
                  <Badge tone={p.tone}>{p.label}</Badge>
                </TableCell>
                <TableCell numeric className="whitespace-nowrap text-ink-muted max-sm:hidden">
                  {formatDate(q.createdAt)}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </TableFrame>
  );
}

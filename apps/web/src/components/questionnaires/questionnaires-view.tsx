import { Badge, Card, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@assay/ui";
import type { QuestionnaireRow } from "@assay/views";
import Link from "next/link";
import { formatDate } from "../../lib/format";
import { progressOf } from "./status";

export function QuestionnairesView({ orgSlug, questionnaires, canCreate }: { orgSlug: string; questionnaires: QuestionnaireRow[]; canCreate: boolean }) {
  if (questionnaires.length === 0) {
    return (
      <Card className="flex flex-col items-start gap-2 px-6 py-6">
        <p className="font-display text-display">No questionnaires yet.</p>
        <p className="text-body text-ink-muted">
          {canCreate ? "Paste a buyer's questions above. Answers cite your approved policies and test results; anything they don't settle comes to you." : "An owner or admin starts one from a buyer's questions."}
        </p>
      </Card>
    );
  }
  return (
    <Card>
      <Table aria-label="Questionnaires">
        <TableHeader>
          <TableRow>
            <TableHead>Questionnaire</TableHead>
            <TableHead className="w-28">Questions</TableHead>
            <TableHead className="w-44">Status</TableHead>
            <TableHead className="w-32">Started</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {questionnaires.map((q) => {
            const p = progressOf(q);
            return (
              <TableRow key={q.id}>
                <TableCell className="max-w-96">
                  <Link href={`/${orgSlug}/questionnaires/${q.id}`} className="block truncate font-medium hover:underline">
                    {q.title}
                  </Link>
                </TableCell>
                <TableCell>{q.total}</TableCell>
                <TableCell>
                  <Badge tone={p.tone}>{p.label}</Badge>
                </TableCell>
                <TableCell className="whitespace-nowrap text-ink-muted">{formatDate(q.createdAt)}</TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </Card>
  );
}

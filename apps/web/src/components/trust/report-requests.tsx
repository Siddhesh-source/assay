import { Card, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@assay/ui";
import type { ReportRequest } from "@assay/trust";
import { formatDate } from "../../lib/format";

export function ReportRequests({ requests }: { requests: ReportRequest[] }) {
  return (
    <section aria-labelledby="requests-heading" className="flex flex-col gap-3">
      <h2 id="requests-heading" className="text-h2 font-semibold">
        Report requests
      </h2>
      {requests.length === 0 ? (
        <Card className="px-6 py-5 text-body text-ink-muted">No requests yet. They appear here when a buyer uses the form on your page.</Card>
      ) : (
        <Card>
          <Table aria-label="Report requests">
            <TableHeader>
              <TableRow>
                <TableHead className="w-56">From</TableHead>
                <TableHead className="w-64">Email</TableHead>
                <TableHead>Message</TableHead>
                <TableHead className="w-32">Asked</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {requests.map((r) => (
                <TableRow key={r.id}>
                  <TableCell>
                    <span className="block font-medium">{r.name}</span>
                    <span className="block text-ink-muted">{r.company}</span>
                  </TableCell>
                  <TableCell className="break-all">{r.email}</TableCell>
                  <TableCell className="break-words whitespace-pre-line text-ink-muted">{r.message || "No message"}</TableCell>
                  <TableCell className="whitespace-nowrap text-ink-muted">{formatDate(r.createdAt)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}
    </section>
  );
}

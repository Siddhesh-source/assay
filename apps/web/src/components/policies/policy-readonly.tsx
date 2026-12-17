import { Card } from "@assay/ui";
import type { PolicyDocument } from "@assay/views";
import Link from "next/link";
import { PolicyMarkdown } from "./policy-markdown";

/** An approved policy as an auditor reads it: the text, and the evidence each [En] points to. */
export function PolicyReadonly({ doc, evidenceBase }: { doc: PolicyDocument; evidenceBase: string }) {
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="flex flex-col gap-4">
        {doc.sections.map((s) => (
          <Card key={s.heading} className="flex flex-col gap-3 p-5">
            <h2 className="text-body font-semibold">{s.heading}</h2>
            <PolicyMarkdown text={s.body_md} citations={doc.citations} evidenceBase={evidenceBase} />
          </Card>
        ))}
      </div>
      <aside aria-label="Evidence cited" className="lg:sticky lg:top-6">
        <Card className="flex flex-col gap-2 p-4">
          <h2 className="text-dense font-semibold">Evidence cited</h2>
          {doc.citations.length ? (
            <ol className="flex flex-col gap-2 text-dense">
              {doc.citations.map((c) => (
                <li key={c.id} id={`citation-${c.id}`} className="flex gap-2">
                  <span className="font-mono text-mono text-ink-muted">{c.id}</span>
                  <span>
                    {c.summary}{" "}
                    {c.source.kind === "test" && c.source.evidenceId ? (
                      <Link prefetch={false} className="text-accent hover:underline" href={`${evidenceBase}?r=${c.source.evidenceId}`}>
                        record #{c.source.seq}
                      </Link>
                    ) : null}
                  </span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-dense text-ink-muted">This version was written by hand and cites no evidence.</p>
          )}
        </Card>
      </aside>
    </div>
  );
}

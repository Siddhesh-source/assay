import type { PolicyCitation } from "@assay/ai/policies";
import { Fragment, type ReactNode } from "react";

// Policy text is markdown from a model or a person. It is rendered as React elements only:
// paragraphs, "- " lists, **bold**, *italic*, `code`, citation chips and confirm markers. No HTML.

const INLINE = /(\[E\d+(?:\s*,\s*E\d+)*\])|(\[OWNER TO CONFIRM:\s*[^\]]+\])|(\*\*[^*]+\*\*)|(\*[^*\s][^*]*\*)|(`[^`]+`)/g;

export function CitationChip({ citation, id, evidenceBase }: { citation: PolicyCitation | undefined; id: string; evidenceBase: string }) {
  const chip = "mx-0.5 inline-flex items-center rounded-control border px-1 font-mono text-mono leading-5 align-baseline";
  if (!citation) {
    return (
      <span className={`${chip} border-critical/40 text-critical`} title="This id isn't in the evidence list">
        {id}
        <span className="sr-only"> (not in the evidence list)</span>
      </span>
    );
  }
  const href = citation.source.kind === "test" && citation.source.evidenceId ? `${evidenceBase}?r=${citation.source.evidenceId}` : `#citation-${id}`;
  return (
    <a href={href} title={citation.summary} aria-label={`${id}: ${citation.summary}`} className={`${chip} border-line text-ink-muted hover:border-ink-muted/40 hover:text-ink`}>
      {id}
    </a>
  );
}

function inline(text: string, citations: Map<string, PolicyCitation>, evidenceBase: string): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(INLINE)) {
    const at = m.index ?? 0;
    if (at > last) out.push(text.slice(last, at));
    const [token] = m;
    const key = `${at}`;
    if (m[1]) {
      const ids = token.slice(1, -1).split(/\s*,\s*/);
      out.push(
        <Fragment key={key}>
          {ids.map((id) => (
            <CitationChip key={id} id={id} citation={citations.get(id)} evidenceBase={evidenceBase} />
          ))}
        </Fragment>,
      );
    } else if (m[2]) {
      const question = token.replace(/^\[OWNER TO CONFIRM:\s*/, "").slice(0, -1);
      out.push(
        <mark key={key} className="rounded-control bg-warn/15 px-1 text-ink" data-confirm>
          <span className="font-medium">To confirm:</span> {question}
        </mark>,
      );
    } else if (m[3]) out.push(<strong key={key}>{token.slice(2, -2)}</strong>);
    else if (m[4]) out.push(<em key={key}>{token.slice(1, -1)}</em>);
    else out.push(<code key={key} className="font-mono text-mono">{token.slice(1, -1)}</code>);
    last = at + token.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

/**
 * One section's body: blank lines separate paragraphs; consecutive "- " lines form a list.
 * `evidenceBase` is the evidence page chips link into: /acme/evidence in the app, /audit/acme/evidence in the portal.
 */
export function PolicyMarkdown({ text, citations, evidenceBase }: { text: string; citations: readonly PolicyCitation[]; evidenceBase: string }) {
  const byId = new Map(citations.map((c) => [c.id, c]));
  const blocks = text.split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);
  return (
    <div className="flex flex-col gap-3 text-body leading-relaxed">
      {blocks.map((block, i) => {
        const lines = block.split("\n").map((l) => l.trim()).filter(Boolean);
        if (lines.every((l) => /^[-*]\s+/.test(l))) {
          return (
            <ul key={i} className="flex list-disc flex-col gap-1 pl-5">
              {lines.map((l, j) => (
                <li key={j}>{inline(l.replace(/^[-*]\s+/, ""), byId, evidenceBase)}</li>
              ))}
            </ul>
          );
        }
        return <p key={i}>{inline(lines.join(" "), byId, evidenceBase)}</p>;
      })}
    </div>
  );
}

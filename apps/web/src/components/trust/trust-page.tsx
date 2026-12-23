import { Badge, Card } from "@assay/ui";
import type { PublicTrust } from "@assay/trust";
import { formatDate, formatDateTime } from "../../lib/format";
import { RequestReport } from "./request-report";

/** The public page (TDD "Key screens"): the company's name leads, Assay is a footnote. Works from 360 px. */
export function TrustPage({ trust }: { trust: PublicTrust }) {
  const { controls, verified, policies } = trust;
  return (
    <div className="min-h-dvh bg-bg">
      <main className="mx-auto flex w-full max-w-240 flex-col gap-12 px-5 py-12 sm:px-8 sm:py-20">
        <header className="flex flex-col gap-4">
          <p className="text-body font-semibold">{trust.name}</p>
          <h1 className="font-display text-display text-balance break-words sm:text-display-xl">{trust.headline}</h1>
          {trust.intro ? <p className="max-w-160 text-body whitespace-pre-line text-ink-muted sm:text-h2 sm:font-normal">{trust.intro}</p> : null}
          {verified?.lastCheckedAt ? (
            <p>
              <Badge tone="pass">Last checked {formatDateTime(verified.lastCheckedAt)}</Badge>
            </p>
          ) : null}
        </header>

        {controls ? (
          <section aria-labelledby="controls" className="flex flex-col gap-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 id="controls" className="text-h2 font-semibold">
                Controls passing now
              </h2>
              {controls.total > 0 ? (
                <p className="text-body text-ink-muted tabular-nums">
                  {controls.passing.length} of {controls.total} checks passing
                </p>
              ) : null}
            </div>
            {controls.passing.length > 0 ? (
              <Card>
                <ul className="grid sm:grid-cols-2">
                  {controls.passing.map((c) => (
                    <li key={c.id} className="flex items-start gap-3 px-5 py-3 text-body">
                      <span aria-hidden className="text-pass">
                        ✓
                      </span>
                      {c.title}
                    </li>
                  ))}
                </ul>
              </Card>
            ) : (
              <Card className="px-5 py-4 text-body text-ink-muted">{controls.total > 0 ? "No checks are passing right now." : "The first checks haven't run yet."}</Card>
            )}
          </section>
        ) : null}

        {policies ? (
          <section aria-labelledby="policies" className="flex flex-col gap-4">
            <h2 id="policies" className="text-h2 font-semibold">
              Policies in force
            </h2>
            <Card className="px-5 py-4 text-body">{policies.length > 0 ? <ul className="grid gap-2 sm:grid-cols-2">{policies.map((p) => <li key={p}>{p}</li>)}</ul> : <p className="text-ink-muted">No policies are published yet.</p>}</Card>
          </section>
        ) : null}

        {trust.acceptRequests ? (
          <section aria-labelledby="request" className="flex flex-col gap-4">
            <h2 id="request" className="text-h2 font-semibold">
              Request the report
            </h2>
            <RequestReport slug={trust.slug} company={trust.name} />
          </section>
        ) : null}

        <footer className="flex flex-col gap-2 border-t border-line pt-6 text-dense text-ink-muted">
          {verified?.chainHead ? (
            <p>
              Results are kept in a tamper-evident record. Its fingerprint on {formatDate(verified.chainHead.date)}: <span className="font-mono text-mono break-all">{verified.chainHead.hash}</span>
            </p>
          ) : null}
          <p>Checked continuously by Assay.</p>
        </footer>
      </main>
    </div>
  );
}

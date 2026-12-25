import type { EvalResult } from "@assay/ai/eval-results";
import { ClaimCheck } from "./claim-check";
import { SAMPLE_CLAIMS } from "./sample-draft";

const JOBS: Record<EvalResult["set"], string> = {
  explain: "Explain a failed check, inventing nothing",
  remediate: "Write the right Terraform fix",
  policy: "Draft a policy with every fact cited",
  questionnaire: "Answer a buyer’s questionnaire",
  injection: "Ignore instructions planted by an attacker",
};
const ORDER = ["explain", "remediate", "policy", "questionnaire", "injection"] as const;

/** The AI layer: agents, what checks them, and how they score. `evals` is newest first. */
export function AgentsSection({ evals }: { evals: EvalResult[] }) {
  const latest = ORDER.flatMap((set) => evals.find((e) => e.set === set) ?? []);
  const cases = latest.reduce((sum, e) => sum + e.cases, 0);
  return (
    <section id="agents" aria-labelledby="agents-heading" className="stone-surface scroll-mt-20 text-on-stone">
      <div className="mx-auto flex w-full max-w-320 flex-col gap-14 px-5 py-24 sm:px-8 lg:py-36">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between lg:gap-16">
          <h2 id="agents-heading" className="max-w-[15ch] font-display text-display-xl">
            Six AI agents that can’t bluff their way past you
          </h2>
          <p className="max-w-120 text-lead text-on-stone-muted">They explain failures, write Terraform, draft policies and answer buyers. Code checks everything they write before you see it. Pick a sentence and watch.</p>
        </div>
        <ClaimCheck claims={SAMPLE_CLAIMS} />
        <div className="grid gap-x-20 gap-y-10 pt-10 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
          <div className="flex flex-col gap-5">
            <h3 className="max-w-[14ch] font-display text-display">{cases} exam questions before any change ships</h3>
            <p className="max-w-100 text-lead text-on-stone-muted">Change a prompt and the agents sit the exam again. Miss one bar and the change can’t merge.</p>
          </div>
          <div className="flex flex-col gap-5">
            <table className="w-full text-left text-lead">
              <caption className="sr-only">How the agents score</caption>
              <thead className="text-body text-on-stone-muted">
                <tr className="border-b border-stone-line">
                  <th scope="col" className="py-3 pr-4 font-normal">The job</th>
                  <th scope="col" className="py-3 pr-4 text-right font-normal">Score</th>
                  <th scope="col" className="py-3 text-right font-normal">Must reach</th>
                </tr>
              </thead>
              <tbody>
                {latest.map((e) => (
                  <tr key={e.set} className="border-b border-stone-line">
                    <th scope="row" className="py-4 pr-4 font-normal">{JOBS[e.set]}</th>
                    <td className="py-4 pr-4 text-right font-semibold whitespace-nowrap text-metal tabular-nums">{e.scores[0]?.value}</td>
                    <td className="py-4 text-right whitespace-nowrap text-on-stone-muted tabular-nums">{e.scores[0]?.bar}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="text-body text-on-stone-muted">Our latest recorded runs. The same cases helped us tune the agents, so expect new ones to score a little lower.</p>
          </div>
        </div>
      </div>
    </section>
  );
}

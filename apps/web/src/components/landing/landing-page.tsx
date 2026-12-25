import type { EvalResult } from "@assay/ai/eval-results";
import { cn, focusRing, LogoMark, SplitDiff } from "@assay/ui";
import type { TestMeta } from "@assay/views";
import { CircleCheck, GitPullRequest, Plus } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { SystemMark } from "../system-mark";
import { AgentsSection } from "./agents-section";
import { BuyerQuestions } from "./buyer-questions";
import { ChainDemo } from "./chain-demo";
import { CheckExplorer } from "./check-explorer";
import { ProductDemo } from "./product-demo";
import { SAMPLE_DIFF, SAMPLE_QUESTIONS, SAMPLE_RECORDS } from "./sample";
import { StoneCanvas } from "./stone-canvas";

const WRAP = "mx-auto w-full max-w-320 px-5 sm:px-8";
const START = cn("inline-flex h-12 items-center rounded-control bg-linear-to-b from-metal-bright to-metal px-6 text-body font-semibold text-stone shadow-primary transition-[filter,transform] hover:brightness-105 active:translate-y-px focus-visible:outline-on-stone", focusRing);
const QUIET = cn("inline-flex h-12 items-center rounded-control border border-on-stone-muted/40 bg-stone/60 px-6 text-body font-medium text-on-stone backdrop-blur-sm transition-colors hover:border-on-stone-muted hover:bg-stone focus-visible:outline-on-stone", focusRing);

const LINKS = [
  { href: "#how", label: "How it works" },
  { href: "#agents", label: "AI agents" },
  { href: "#evidence", label: "Evidence" },
  { href: "#checks", label: "Checks" },
  { href: "#questions", label: "Questions" },
];

const SYSTEMS = [
  { system: "aws", name: "AWS" },
  { system: "github", name: "GitHub" },
  { system: "google", name: "Google Workspace" },
] as const;

type Props = {
  tests: TestMeta[];
  /** What each failing check means, by test id. */
  headlines: Record<string, string>;
  /** The sample chain's hashes, computed on the server. */
  hashes: string[];
  /** Every recorded agent eval, newest first. */
  evals: EvalResult[];
};

/** What a visitor sees at "/". */
export function LandingPage({ tests, headlines, hashes, evals }: Props) {
  return (
    <div className="bg-surface text-ink">
      <header className="fixed inset-x-0 top-3 z-30 px-3">
        <div className="mx-auto flex h-14 max-w-310 items-center justify-between gap-6 rounded-card border border-stone-line bg-stone/90 pr-2 pl-4 text-on-stone shadow-overlay backdrop-blur-md">
          <Link href="/" className={cn("flex items-center gap-2.5 rounded-control font-display text-h2 font-semibold focus-visible:outline-on-stone", focusRing)}>
            <LogoMark className="size-7" />
            Assay
          </Link>
          <nav aria-label="Main" className="flex items-center gap-1 text-body">
            {LINKS.map((l) => (
              <a key={l.href} href={l.href} className={cn("rounded-control px-3 py-2 text-on-stone-muted transition-colors hover:text-on-stone max-md:hidden", focusRing)}>
                {l.label}
              </a>
            ))}
            <Link href="/sign-in" className={cn("ml-3 inline-flex h-10 items-center rounded-control bg-on-stone px-4 font-medium text-stone transition-opacity hover:opacity-90", focusRing)}>
              Sign in
            </Link>
          </nav>
        </div>
      </header>

      <main>
        <section aria-labelledby="hero" className="relative overflow-hidden bg-stone text-on-stone">
          <StoneCanvas text="left" className="max-h-220" />
          <div aria-hidden className="absolute inset-x-0 top-0 h-220 bg-linear-to-b from-transparent from-70% to-stone-deep" />
          <div aria-hidden className="absolute inset-x-0 top-220 bottom-0 bg-stone-deep" />
          <div className={cn(WRAP, "relative pb-24")}>
            <div className="flex max-w-180 flex-col gap-7 pt-32 pb-44 sm:pt-38 lg:pb-16">
              <h1 id="hero" className="max-w-[13ch] font-display text-hero">
                Know what your auditor will find before they do.
              </h1>
              <p className="max-w-120 text-lead text-on-stone-muted">Assay tests your cloud, code and accounts every hour. Its agents explain what fails, write the Terraform fix, draft your policies and answer your buyers. You approve every change.</p>
              <div className="flex flex-wrap items-center gap-3">
                <Link href="/sign-in" className={START}>
                  Connect your first system
                </Link>
                <a href="#demo" className={QUIET}>
                  Try it right here
                </a>
              </div>
            </div>
            <ProductDemo systems={SYSTEMS.map((s) => ({ ...s, count: tests.filter((t) => t.connector === s.system).length }))} headlines={headlines} hashes={hashes} />
          </div>
        </section>

        <section aria-label="Systems it reads" className="border-b border-line">
          <div className={cn(WRAP, "grid divide-line max-md:divide-y md:grid-cols-3 md:divide-x")}>
            <Reads mark={<SystemMark system="aws" className="size-11" />} name="AWS">
              Sign-in, encryption, public storage, logging and backups
            </Reads>
            <Reads mark={<SystemMark system="github" className="size-11" />} name="GitHub">
              Reviews, branch protection, two-factor and security alerts
            </Reads>
            <Reads mark={<SystemMark system="google" className="size-11" />} name="Google Workspace">
              2-step verification, admins and people who have left
            </Reads>
          </div>
        </section>

        <section id="how" aria-labelledby="how-heading" className="scroll-mt-20 bg-bg">
          <div className={cn(WRAP, "py-24 lg:py-36")}>
            <h2 id="how-heading" className="max-w-[16ch] pb-14 font-display text-display-xl lg:pb-20">
              One failing check, from found to fixed
            </h2>
            <div className="flex flex-col gap-6">
              <Panel title="It says what’s wrong, and why it matters" body="Plain code decides pass or fail. A model then explains the failure using only the settings that were read, so you can see what it’s based on." className="lg:top-24">
                <div className="flex flex-col gap-6">
                  <div className="flex items-center gap-4">
                    <SystemMark system="aws" className="size-11" />
                    <p className="text-h1 font-semibold">{headlines["AWS-05"]}</p>
                  </div>
                  <p className="text-lead text-ink-muted">Public access isn’t blocked on the invoices bucket, so one wrong policy would expose every invoice in it. Your auditor will ask how you prevent that.</p>
                  <dl className="grid grid-cols-[minmax(0,1fr)_auto] rounded-card border border-line bg-bg font-mono text-body">
                    {["blockPublicAcls", "blockPublicPolicy", "restrictPublicBuckets"].map((name) => (
                      <div key={name} className="col-span-2 grid grid-cols-subgrid border-b border-line px-5 py-3 last:border-b-0">
                        <dt className="truncate">{name}</dt>
                        <dd className="text-critical">false</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              </Panel>
              <Panel title="It writes the fix in your own Terraform" body="The change is made against your repository and checked before you see it. If a check fails, the draft never reaches you as ready." className="lg:top-30">
                <div className="flex flex-col gap-5">
                  <p className="font-mono text-body text-ink-muted">infra/s3.tf</p>
                  <SplitDiff label="The change to infra/s3.tf" rows={SAMPLE_DIFF} />
                  <ul className="grid gap-3 text-body sm:grid-cols-3">
                    {["Only allowed folders", "Terraform formats", "Terraform validates"].map((c) => (
                      <li key={c} className="flex items-center gap-2">
                        <CircleCheck aria-hidden strokeWidth={1.5} className="size-4.5 text-pass" />
                        {c}
                      </li>
                    ))}
                  </ul>
                </div>
              </Panel>
              <Panel title="You approve it. Your team merges it." body="Approving opens a pull request, and that’s all it does. Your reviewers and your pipeline take it from there, and the next scan confirms the fix." className="lg:top-36">
                <div className="flex flex-col gap-6">
                  <div className="flex items-start gap-4">
                    <GitPullRequest aria-hidden strokeWidth={1.5} className="mt-1 size-6 text-pass" />
                    <div className="flex flex-col gap-1">
                      <p className="text-h1 font-semibold">Block public access on the invoices bucket</p>
                      <p className="text-body text-ink-muted">northwind/infra, 1 file changed</p>
                    </div>
                  </div>
                  <ol className="flex flex-col">
                    {[
                      ["Priya approved the fix in Assay", "10:02"],
                      ["Assay opened the pull request", "10:02"],
                      ["Sam reviewed and merged it", "10:40"],
                      ["The next scan passed, and the proof was recorded", "11:00"],
                    ].map(([what, when]) => (
                      <li key={what} className="relative flex items-baseline justify-between gap-4 border-l border-line py-3 pl-7 text-body before:absolute before:top-4.5 before:-left-1 before:size-2 before:rounded-pill before:bg-accent">
                        {what}
                        <span className="text-dense text-ink-muted tabular-nums">{when}</span>
                      </li>
                    ))}
                  </ol>
                </div>
              </Panel>
            </div>
          </div>
        </section>

        <AgentsSection evals={evals} />

        <section id="evidence" aria-labelledby="proof-heading" className="scroll-mt-20">
          <div className={cn(WRAP, "grid gap-x-20 gap-y-12 py-24 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:py-36")}>
            <div className="flex flex-col gap-6 lg:sticky lg:top-32 lg:self-start">
              <h2 id="proof-heading" className="max-w-[12ch] font-display text-display-xl">
                Try to rewrite history
              </h2>
              <p className="max-w-110 text-lead text-ink-muted">Every result is stamped with a hash that covers the one before it. Change a word on any of these plates and see what happens to the rest.</p>
              <p className="max-w-110 text-body text-ink-muted">Your auditor gets a read-only portal with the same records, and can check the whole chain without asking you for a screenshot.</p>
            </div>
            <ChainDemo records={SAMPLE_RECORDS} hashes={hashes} />
          </div>
        </section>

        <section id="checks" aria-labelledby="checks-heading" className="stone-surface scroll-mt-20 text-on-stone">
          <div className={cn(WRAP, "flex flex-col gap-14 py-24 lg:py-36")}>
            <div className="flex flex-col gap-5">
              <h2 id="checks-heading" className="max-w-[16ch] font-display text-display-xl">
                {tests.length} checks, run every hour
              </h2>
              <p className="max-w-140 text-lead text-on-stone-muted">Assayers rub metal on a dark stone and read the streak. Assay does the same to your settings. This is everything it tests today.</p>
            </div>
            <CheckExplorer tests={tests} headlines={headlines} />
          </div>
        </section>

        <section aria-labelledby="answers-heading" className="bg-bg">
          <div className={cn(WRAP, "flex flex-col gap-14 py-24 lg:py-36")}>
            <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between lg:gap-16">
              <h2 id="answers-heading" className="max-w-[14ch] font-display text-display-xl">
                When it doesn’t know, it says so
              </h2>
              <p className="max-w-110 text-lead text-ink-muted">Buyers send long security questionnaires. Assay answers from your scans and approved policies, names its source, and hands you the rest.</p>
            </div>
            <BuyerQuestions questions={SAMPLE_QUESTIONS} />
          </div>
        </section>

        <section id="questions" aria-labelledby="questions-heading" className="scroll-mt-20">
          <div className={cn(WRAP, "grid gap-x-20 gap-y-12 py-24 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:py-36")}>
            <h2 id="questions-heading" className="max-w-[12ch] font-display text-display-xl lg:sticky lg:top-32 lg:self-start">
              What you’ll want to know first
            </h2>
            <div className="border-t border-line">
              <Faq question="Can it change anything in our systems?">No. Access is read-only. The one thing it can write is a pull request that someone on your team approved, plus alerts to a Slack channel you pick. It never merges.</Faq>
              <Faq question="Does AI decide whether we pass?">No. Every pass or fail comes from plain, repeatable code. Models explain failures and draft fixes, policies and answers, and a person approves each one.</Faq>
              <Faq question="What if the AI makes something up?">Its work is checked by code before you see it. Policy facts must quote their evidence, answers must name a source, and fixes must pass Terraform’s own checks. What can’t be backed up comes to you as a question.</Faq>
              <Faq question="Does it read our customers’ data?">No. It reads settings: whether a bucket blocks public access, not what’s in the bucket.</Faq>
              <Faq question="Will this get us certified?">Only an independent CPA firm can issue a SOC 2 report. Assay gets you ready for one, and gives the auditor evidence they can check.</Faq>
              <Faq question="What does our auditor see?">A read-only portal with your controls, evidence and approved policies, for the dates you choose. What they open is recorded.</Faq>
              <Faq question="How do we stop?">Delete the role in AWS, uninstall the GitHub App, or remove Assay in Google Workspace. Each one ends access from your side.</Faq>
            </div>
          </div>
        </section>
      </main>

      <footer className="relative overflow-hidden bg-stone text-on-stone">
        <StoneCanvas text="left" />
        <div className={cn(WRAP, "relative flex min-h-160 flex-col justify-between gap-40 pt-24 pb-8 lg:pt-32")}>
          <div className="flex flex-col items-start gap-9">
            <h2 className="max-w-[14ch] font-display text-hero">See your first results today.</h2>
            <Link href="/sign-in" className={START}>
              Connect your first system
            </Link>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-card border border-stone-line bg-stone px-5 py-4 text-body text-on-stone-muted">
            <span className="flex items-center gap-2.5">
              <LogoMark />
              Assay, AI agents for SOC 2
            </span>
            <Link href="/sign-in" className="hover:text-on-stone">
              Sign in
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}

function Reads({ mark, name, children }: { mark: ReactNode; name: string; children: ReactNode }) {
  return (
    <div className="flex items-center gap-4 py-8 md:px-8 md:first:pl-0 md:last:pr-0">
      {mark}
      <p className="text-body text-ink-muted">
        <span className="block text-lead font-semibold text-ink">{name}</span>
        {children}
      </p>
    </div>
  );
}

/** One step of the story. On tall screens each slides over the one before, like sheets on a desk. */
function Panel({ title, body, className, children }: { title: string; body: string; className: string; children: ReactNode }) {
  return (
    <div className={cn("grid gap-x-16 gap-y-10 rounded-card border border-line bg-surface p-6 shadow-panel sm:p-10 lg:min-h-120 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)] lg:p-14 [@media(min-height:44rem)]:lg:sticky", className)}>
      <div className="flex flex-col gap-4">
        <h3 className="font-display text-display">{title}</h3>
        <p className="max-w-100 text-lead text-ink-muted">{body}</p>
      </div>
      <div className="min-w-0 self-center">{children}</div>
    </div>
  );
}

function Faq({ question, children }: { question: string; children: ReactNode }) {
  return (
    <details className="group border-b border-line">
      <summary className={cn("flex cursor-pointer list-none items-center justify-between gap-6 py-6 text-lead font-semibold [&::-webkit-details-marker]:hidden", focusRing)}>
        {question}
        <Plus aria-hidden strokeWidth={1.5} className="size-5 shrink-0 text-ink-muted transition-transform duration-(--motion-quick-duration) ease-quick group-open:rotate-45 motion-reduce:transition-none" />
      </summary>
      <p className="max-w-150 pb-7 text-lead text-ink-muted">{children}</p>
    </details>
  );
}

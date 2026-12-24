import { Badge, cn, focusRing, LogoMark, SeverityDot, SplitDiff } from "@assay/ui";
import type { TestMeta } from "@assay/views";
import Link from "next/link";
import type { ReactNode } from "react";
import { ChainDemo } from "./chain-demo";
import { SAMPLE_DIFF, SAMPLE_RECORDS } from "./sample";
import { Touchstone } from "./touchstone";

const WRAP = "mx-auto w-full max-w-312 px-5 sm:px-8";
const START = cn("inline-flex h-12 items-center rounded-control bg-metal px-6 text-body font-semibold text-stone transition-opacity hover:opacity-90 focus-visible:outline-on-stone", focusRing);
const QUIET = cn("rounded-control text-body text-on-stone underline decoration-on-stone-muted underline-offset-4 hover:decoration-on-stone focus-visible:outline-on-stone", focusRing);

/** What a visitor sees at "/". `hashes` are the sample chain's, computed on the server. */
export function LandingPage({ tests, hashes }: { tests: TestMeta[]; hashes: string[] }) {
  return (
    <div className="bg-surface text-ink">
      <div className="bg-stone text-on-stone">
        <header className={cn(WRAP, "flex h-18 items-center justify-between gap-6")}>
          <Link href="/" className={cn("flex items-center gap-2.5 rounded-control font-display text-h2 font-semibold", focusRing)}>
            <LogoMark className="size-7" />
            Assay
          </Link>
          <nav aria-label="Main" className="flex items-center gap-7 text-body">
            <a href="#how" className="hover:underline max-sm:hidden">
              How it works
            </a>
            <a href="#limits" className="hover:underline max-sm:hidden">
              What it won’t do
            </a>
            <Link href="/sign-in" className="font-medium hover:underline">
              Sign in
            </Link>
          </nav>
        </header>
      </div>

      <main>
        <div className="bg-stone text-on-stone">
          <section aria-labelledby="hero" className={cn(WRAP, "flex flex-col gap-14 pt-12 pb-20 lg:pt-16")}>
            <div className="flex flex-col gap-8 lg:flex-row lg:items-end lg:justify-between lg:gap-16">
              <h1 id="hero" className="max-w-[13ch] font-display text-hero">
                Know what your auditor will find before they do.
              </h1>
              <div className="flex max-w-100 flex-col gap-7 lg:pb-2">
                <p className="text-lead text-on-stone-muted">Assay reads your cloud, code and account settings, tests them against SOC 2, and drafts the fix for what fails. You approve every change.</p>
                <div className="flex flex-wrap items-center gap-x-7 gap-y-4">
                  <Link href="/sign-in" className={START}>
                    Connect your first system
                  </Link>
                  <a href="#how" className={QUIET}>
                    See how it works
                  </a>
                </div>
              </div>
            </div>
            <div className="flex flex-col gap-8 border-t border-stone-line pt-8">
              <p className="max-w-160 text-body text-on-stone">
                Assayers rub metal on a dark stone and read the streak. These are the {tests.length} checks Assay runs, from a sample scan: bright streaks pass, dull ones need work.
              </p>
              <Touchstone tests={tests} />
            </div>
          </section>
        </div>

      <section id="how" aria-labelledby="how-heading" className={cn(WRAP, "flex scroll-mt-6 flex-col gap-16 py-24 lg:gap-24 lg:py-32")}>
        <h2 id="how-heading" className="max-w-[18ch] font-display text-display-xl">
          One failing check, from found to fixed
        </h2>
        <Step title="It says what’s wrong, and why it matters" body="Plain code decides pass or fail. A model then explains the failure using only the settings that were read, so you can see what it’s based on.">
          <div className="flex flex-col gap-4 rounded-card bg-bg p-6 sm:p-8">
            <p className="flex items-baseline gap-3 text-lead font-semibold">
              <SeverityDot severity="critical" />
              Anyone on the internet can be given access to your invoices bucket
            </p>
            <p className="max-w-160 text-body text-ink-muted">Public access isn’t blocked on the bucket, so one wrong policy or upload setting would expose every invoice in it. Your auditor will ask how you prevent that.</p>
            <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-1.5 border-t border-line pt-4 font-mono text-mono">
              <dt className="text-ink-muted">BlockPublicAcls</dt>
              <dd className="text-critical">false</dd>
              <dt className="text-ink-muted">BlockPublicPolicy</dt>
              <dd className="text-critical">false</dd>
            </dl>
          </div>
        </Step>
        <Step title="It writes the fix in your own Terraform" body="The change is made against your repository and checked before you see it. If a check fails, the draft never reaches you as ready.">
          <SplitDiff label="Sample change to infra/s3.tf" rows={SAMPLE_DIFF} />
        </Step>
        <Step title="You approve it. Your team merges it." body="Approving opens a pull request, and that’s all it does. Your reviewers and your pipeline take it from there, and the next scan confirms the fix.">
          <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-3 rounded-card bg-bg p-6 sm:p-8">
            <div className="flex flex-col gap-1">
              <p className="text-lead font-semibold">Block public access on the invoices bucket</p>
              <p className="text-body text-ink-muted">1 file changed, opened after an owner approved it</p>
            </div>
            <Badge tone="pass">Passing on the next scan</Badge>
          </div>
        </Step>
      </section>

      <section aria-labelledby="proof-heading" className="bg-bg">
        <div className={cn(WRAP, "grid gap-x-20 gap-y-12 py-24 lg:grid-cols-2 lg:py-32")}>
          <div className="flex flex-col gap-6 lg:sticky lg:top-24 lg:self-start">
            <h2 id="proof-heading" className="max-w-[16ch] font-display text-display-xl">
              Try to rewrite history
            </h2>
            <p className="max-w-120 text-lead text-ink-muted">Every result is stored with a hash that covers the one before it. Change a record here and see what happens to the rest.</p>
            <p className="max-w-120 text-body text-ink-muted">Your auditor gets a read-only portal with the same records, and can check the whole chain themselves.</p>
          </div>
          <ChainDemo records={SAMPLE_RECORDS} hashes={hashes} />
        </div>
      </section>

      <section aria-labelledby="answers-heading" className={cn(WRAP, "flex flex-col gap-14 py-24 lg:py-32")}>
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between lg:gap-16">
          <h2 id="answers-heading" className="max-w-[17ch] font-display text-display-xl">
            When it doesn’t know, it says so
          </h2>
          <p className="max-w-110 text-lead text-ink-muted">Policies and buyer questionnaires are drafted from your own scans and approved policies. What they can’t back up comes to you as a question.</p>
        </div>
        <div className="grid border-t border-line md:grid-cols-2 md:divide-x md:divide-line">
          <Answer question="Do all employees use multi-factor authentication?" status={<Badge tone="pass">Answered</Badge>} note="From the 2-step verification check and your access policy">
            Yes. Every active Google Workspace account has 2-step verification, checked on the latest scan.
          </Answer>
          <Answer question="When was your last penetration test?" status={<Badge tone="warn">Needs you</Badge>} note="Nothing in your scans or policies covers this">
            Assay leaves this blank and sends it to the person you choose.
          </Answer>
        </div>
      </section>

      <section id="limits" aria-labelledby="limits-heading" className="scroll-mt-6 border-t border-line">
        <div className={cn(WRAP, "grid gap-x-20 gap-y-12 py-24 lg:grid-cols-[1fr_1.4fr] lg:py-32")}>
          <h2 id="limits-heading" className="max-w-[14ch] font-display text-display-xl">
            What it won’t do
          </h2>
          <dl className="flex flex-col">
            <Limit term="Change your systems">Access is read-only. The one thing it can write is a pull request you approved, plus alerts to a Slack channel you pick.</Limit>
            <Limit term="Merge anything">A person on your team always does that.</Limit>
            <Limit term="Let AI decide a result">Every pass or fail comes from code you can read. Models only explain and draft.</Limit>
            <Limit term="Certify you">Only an independent CPA firm can issue a SOC 2 report. Assay gets you ready for one.</Limit>
          </dl>
        </div>
      </section>

      </main>

      <footer className="bg-stone text-on-stone">
        <div className={cn(WRAP, "flex flex-col items-start gap-9 py-24")}>
          <h2 className="max-w-[16ch] font-display text-display-xl">See your first results today.</h2>
          <Link href="/sign-in" className={START}>
            Connect your first system
          </Link>
        </div>
        <div className={WRAP}>
          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-stone-line py-8 text-dense text-on-stone-muted">
          <span className="flex items-center gap-2.5">
            <LogoMark />
            Assay, SOC 2 readiness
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

function Step({ title, body, children }: { title: string; body: string; children: ReactNode }) {
  return (
    <div className="grid items-start gap-x-16 gap-y-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
      <div className="flex flex-col gap-3">
        <h3 className="text-lead font-semibold">{title}</h3>
        <p className="max-w-120 text-body text-ink-muted">{body}</p>
      </div>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

function Answer({ question, status, note, children }: { question: string; status: ReactNode; note: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-3 py-8 max-md:border-b max-md:border-line md:first:pr-12 md:last:pl-12">
      {status}
      <h3 className="text-lead font-semibold">{question}</h3>
      <p className="text-body">{children}</p>
      <p className="text-dense text-ink-muted">{note}</p>
    </div>
  );
}

function Limit({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5 border-b border-line py-6 first:pt-0 last:border-b-0">
      <dt className="text-lead font-semibold">{term}</dt>
      <dd className="max-w-140 text-body text-ink-muted">{children}</dd>
    </div>
  );
}

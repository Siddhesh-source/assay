import { type ReactNode } from "react";
import { cn } from "./cn";
import { Streak } from "./streak";

export type PageHeaderProps = {
  title: ReactNode;
  /** One sentence: what this page is for. */
  description?: ReactNode;
  /** A link back to the list this page came from. */
  back?: ReactNode;
  /** Status and facts under the title. */
  meta?: ReactNode;
  actions?: ReactNode;
};

/** The top of every page: title, one sentence, actions on the right. */
export function PageHeader({ title, description, back, meta, actions }: PageHeaderProps) {
  return (
    <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
      <div className="flex min-w-0 flex-col gap-1.5">
        {back ? <div className="text-dense text-ink-muted">{back}</div> : null}
        <h1 className="font-display text-h1 font-semibold break-words">{title}</h1>
        {description ? <p className="max-w-160 text-body text-ink-muted">{description}</p> : null}
        {meta}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}

type SectionProps = { id: string; title: ReactNode; description?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string };

/** A titled part of a page. `id` names the heading, which labels the region. */
export function Section({ id, title, description, actions, children, className }: SectionProps) {
  return (
    <section aria-labelledby={id} className={cn("flex flex-col gap-4", className)}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 id={id} className="text-h2 font-semibold">
            {title}
          </h2>
          {description ? <p className="max-w-160 text-dense text-ink-muted">{description}</p> : null}
        </div>
        {actions}
      </div>
      {children}
    </section>
  );
}

/** One setting per row: what it is on the left, the controls on the right, a rule between rows. */
export function SettingsSection({ id, title, description, actions, mark, children, className }: SectionProps & { /** A logo above the title. */ mark?: ReactNode }) {
  return (
    <section aria-labelledby={id} className={cn("grid gap-x-10 gap-y-5 border-t border-line pt-8 xl:grid-cols-[17rem_minmax(0,1fr)]", className)}>
      <div className="flex flex-col items-start gap-3">
        {mark}
        <div className="flex flex-col gap-1.5">
          <h2 id={id} className="text-h2 font-semibold">
            {title}
          </h2>
          {description ? <p className="max-w-160 text-dense text-ink-muted">{description}</p> : null}
        </div>
        {actions}
      </div>
      <div className="flex min-w-0 flex-col gap-4">{children}</div>
    </section>
  );
}

type EmptyStateProps = { title: ReactNode; children?: ReactNode; action?: ReactNode; className?: string };

/** What belongs here, why it's empty, and the one thing to do about it. */
export function EmptyState({ title, children, action, className }: EmptyStateProps) {
  return (
    <div className={cn("flex items-center gap-6 border-y border-line py-10 max-sm:flex-col max-sm:items-start", className)}>
      <div aria-hidden className="flex w-28 shrink-0 -rotate-6 flex-col gap-1.5 rounded-card bg-stone px-4 py-5 shadow-panel">
        {[4, 9, 14].map((seed) => (
          <Streak key={seed} short seed={seed} tone="empty" />
        ))}
      </div>
      <div className="flex flex-col items-start gap-1.5">
        <p className="text-h2 font-semibold">{title}</p>
        {children ? <p className="max-w-160 text-body text-ink-muted">{children}</p> : null}
        {action ? <div className="mt-3">{action}</div> : null}
      </div>
    </div>
  );
}

"use client";

import { ArrowUpRight, Check, Copy } from "lucide-react";
import { useEffect, useState } from "react";
import { cn } from "./cn";
import { focusRing } from "./focus";

/** First 4 and last 4 characters, joined by an ellipsis. Short values are shown whole. */
export function formatHash(hash: string): string {
  const value = hash.trim();
  return value.length <= 9 ? value : `${value.slice(0, 4)}…${value.slice(-4)}`;
}

export type HashChipProps = {
  hash: string;
  /** What the hash identifies, for screen readers. Defaults to "hash". */
  label?: string;
  /** Optional link to the record the hash belongs to. */
  href?: string;
  className?: string;
};

const COPIED_MS = 1500;

/** Shows first4…last4 in mono, unboxed so a column of them stays quiet; click copies the full value. */
export function HashChip({ hash, label = "hash", href, className }: HashChipProps) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), COPIED_MS);
    return () => clearTimeout(timer);
  }, [copied]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(hash);
      setCopied(true);
    } catch {
      // Clipboard can be denied (insecure context, permissions). The full value stays in the title.
    }
  }

  const Icon = copied ? Check : Copy;

  return (
    <span className={cn("inline-flex shrink-0 items-center gap-0.5", className)}>
      <button
        type="button"
        onClick={copy}
        // The name starts with what's on screen (WCAG 2.5.3); the full value is the description.
        title={hash}
        aria-label={`${formatHash(hash)}, copy ${label}`}
        data-copied={copied || undefined}
        className={cn(
          "group/hash -mx-1.5 inline-flex h-6 shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-control px-1.5 font-mono text-mono text-ink",
          "transition-colors duration-(--motion-instant-duration) ease-instant hover:bg-ink/6",
          focusRing,
        )}
      >
        <span>{formatHash(hash)}</span>
        <Icon aria-hidden className={cn("size-3", copied ? "text-pass" : "text-ink-muted opacity-0 group-hover/hash:opacity-100 group-focus-visible/hash:opacity-100 pointer-coarse:opacity-100")} strokeWidth={1.5} />
      </button>
      {href ? (
        <a
          href={href}
          aria-label={`Open ${label} ${formatHash(hash)}`}
          className={cn("inline-flex size-6 items-center justify-center rounded-control text-ink-muted hover:text-ink", focusRing)}
        >
          <ArrowUpRight aria-hidden className="size-3.5" strokeWidth={1.5} />
        </a>
      ) : null}
      <span role="status" className="sr-only">
        {copied ? "Copied" : ""}
      </span>
    </span>
  );
}

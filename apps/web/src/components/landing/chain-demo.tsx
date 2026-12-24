"use client";

import { Button, cn, focusRing, formatHash } from "@assay/ui";
import { Check, X } from "lucide-react";
import { useRef, useState } from "react";
import { chainHashes, firstBroken } from "./chain";
import { SAMPLE_GENESIS, type SampleRecord } from "./sample";

async function browserSha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Five chained records the visitor can tamper with. The hashes are real and recomputed on every keystroke. */
export function ChainDemo({ records, hashes }: { records: SampleRecord[]; hashes: string[] }) {
  const [texts, setTexts] = useState(() => records.map((r) => r.text));
  const [current, setCurrent] = useState(hashes);
  const [unavailable, setUnavailable] = useState(false);
  const latest = useRef(0);
  const broken = firstBroken(hashes, current);

  async function change(next: string[]) {
    // Browsers only offer hashing on https pages and localhost.
    if (!globalThis.crypto?.subtle) return setUnavailable(true);
    setTexts(next);
    const turn = ++latest.current;
    const recomputed = await chainHashes(records.map((r, i) => ({ seq: r.seq, text: next[i] ?? "" })), SAMPLE_GENESIS, browserSha256);
    if (turn === latest.current) setCurrent(recomputed);
  }

  return (
    <div className="flex flex-col gap-5">
      <ol aria-label="Sample evidence records">
        {records.map((r, i) => {
          const bad = broken !== -1 && i >= broken;
          return (
            <li key={r.seq} data-testid={`sample-${r.seq}`} data-state={bad ? "broken" : "verified"} className="relative pb-5 last:pb-0">
              {i < records.length - 1 ? <span aria-hidden className={cn("absolute bottom-0 left-9 h-5 w-1 -translate-x-1/2", broken !== -1 && i + 1 >= broken ? "bg-critical/50" : "bg-plate-line")} /> : null}
              <div className={cn("plate-surface relative flex items-center gap-4 rounded-control border border-plate-line py-3 pr-5 pl-4 max-sm:gap-2 max-sm:pr-3 text-on-plate shadow-panel transition-[filter,transform] duration-(--motion-settle-duration) ease-settle motion-reduce:transition-none", bad && "brightness-90 sepia-[.35] motion-safe:-rotate-[.4deg]")}>
                <span className="flex size-10 shrink-0 items-center justify-center rounded-control border border-plate-line bg-plate-low/60 inset-shadow-xs">{bad ? <X aria-label="Broken" className="size-5" strokeWidth={2} /> : <Check aria-label="Verified" className="size-5" strokeWidth={2} />}</span>
                <div className="flex min-w-0 flex-1 flex-col">
                  <input
                    aria-label={`Record ${r.seq}`}
                    value={texts[i]}
                    maxLength={80}
                    spellCheck={false}
                    autoComplete="off"
                    onChange={(e) => void change(texts.map((t, j) => (j === i ? e.target.value : t)))}
                    className={cn("h-8 w-full rounded-control border border-transparent bg-transparent px-2 text-lead font-medium max-sm:text-body hover:border-plate-line hover:bg-plate/70 focus:bg-plate", focusRing)}
                  />
                  <span className="flex justify-between gap-3 px-2 font-mono text-mono">
                    <span>#{r.seq}</span>
                    <span className={bad ? "line-through" : undefined}>{formatHash(current[i] ?? "")}</span>
                  </span>
                </div>
              </div>
            </li>
          );
        })}
      </ol>
      <div className="flex min-h-9 flex-wrap items-center justify-between gap-3">
        <p role="status" className={cn("text-body font-medium", broken === -1 ? "text-pass" : "text-critical")}>
          {unavailable
            ? "Changing records needs a secure (https) page."
            : broken === -1
              ? `${records.length} records verified.`
              : `Record ${records[broken]?.seq} was changed. ${broken === records.length - 1 ? "Its hash no longer matches." : "Nothing after it matches."}`}
        </p>
        {broken === -1 ? null : (
          <Button size="sm" onClick={() => void change(records.map((r) => r.text))}>
            Put it back
          </Button>
        )}
      </div>
    </div>
  );
}

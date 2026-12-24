"use client";

import { cn, focusRing, Kbd, Palette, PaletteContent, PaletteTrigger } from "@assay/ui";
import { Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useState, useSyncExternalStore, type KeyboardEvent } from "react";
import { NAV_ICONS, type Command } from "./nav";

/** Every word typed has to appear in the command's name or its other words. */
export function matching(commands: readonly Command[], query: string): Command[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return commands.filter((c) => words.every((w) => `${c.label} ${c.also ?? ""}`.toLowerCase().includes(w)));
}

const neverChanges = () => () => {};
const isMac = () => /Mac|iPhone|iPad/.test(navigator.platform);

/** ⌘K or Ctrl K: go anywhere by typing a few letters (TDD principle 3). */
export function CommandMenu({ commands }: { commands: Command[] }) {
  const router = useRouter();
  const listId = useId();
  const onMac = useSyncExternalStore(neverChanges, isMac, () => true);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [at, setAt] = useState(0);
  const results = matching(commands, query);
  const current = results[Math.min(at, results.length - 1)];

  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key.toLowerCase() !== "k" || !(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey) return;
      e.preventDefault();
      setOpen((o) => !o);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  function go(command: Command | undefined) {
    if (!command) return;
    setOpen(false);
    router.push(command.href);
  }

  function onKeyDown(e: KeyboardEvent) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (results.length > 0) setAt((Math.min(at, results.length - 1) + (e.key === "ArrowDown" ? 1 : -1) + results.length) % results.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      go(current);
    }
  }

  return (
    <Palette
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        setQuery("");
        setAt(0);
      }}
    >
      <PaletteTrigger className={cn("flex h-9 w-full cursor-pointer items-center gap-2 rounded-control border border-line bg-surface px-2.5 text-dense text-ink-muted shadow-raised transition-colors hover:border-ink-muted/40 hover:text-ink", focusRing)}>
        <Search aria-hidden className="size-4" strokeWidth={1.5} />
        <span className="flex-1 text-left">Go to…</span>
        <Kbd aria-hidden>{onMac ? "⌘K" : "Ctrl K"}</Kbd>
      </PaletteTrigger>
      <PaletteContent title="Go to a page">
          <div className="flex items-center gap-3 border-b border-line px-4">
            <Search aria-hidden className="size-4.5 text-ink-muted" strokeWidth={1.5} />
            <input
              role="combobox"
              aria-label="Go to a page"
              aria-expanded="true"
              aria-controls={listId}
              aria-activedescendant={current ? `${listId}-${current.href}` : undefined}
              autoComplete="off"
              placeholder="Where to?"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setAt(0);
              }}
              onKeyDown={onKeyDown}
              className="h-13 flex-1 bg-transparent text-lead outline-none placeholder:text-ink-muted"
            />
          </div>
          <ul id={listId} role="listbox" aria-label="Pages" className="flex max-h-80 flex-col gap-0.5 overflow-y-auto p-2">
            {results.map((c, i) => {
              const Icon = NAV_ICONS[c.icon];
              return (
                <li
                  key={c.href}
                  id={`${listId}-${c.href}`}
                  role="option"
                  aria-selected={c === current}
                  onMouseMove={() => setAt(i)}
                  onClick={() => go(c)}
                  className="flex h-10 cursor-pointer items-center gap-3 rounded-control px-2.5 text-body aria-selected:bg-accent/10"
                >
                  <Icon aria-hidden className="size-4.5 text-ink-muted" strokeWidth={1.5} />
                  {c.label}
                </li>
              );
            })}
          </ul>
          <p role="status" className={results.length === 0 ? "px-4 pb-5 text-body text-ink-muted" : "sr-only"}>
            {results.length === 0 ? `Nothing called “${query}”.` : `${results.length} pages`}
          </p>
      </PaletteContent>
    </Palette>
  );
}

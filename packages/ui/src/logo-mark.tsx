import { cn } from "./cn";

/** A touchstone with one streak of metal across it. Decorative: always beside the name it stands for. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={cn("size-6 shrink-0", className)}>
      <path d="M6 1h12l5 5v12l-5 5H6l-5-5V6z" className="fill-stone stroke-stone-line" strokeWidth={1} />
      <path d="M6.5 16.6 16.2 6.4l1.6 1.5L8.4 18z" className="fill-metal" />
      <path d="M6.5 16.6 16.2 6.4l.5.5L7 17.2z" className="fill-metal-bright" />
    </svg>
  );
}

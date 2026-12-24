import { cn } from "./cn";

const GRAINS = [3, 11, 19, 42];

export type StreakProps = {
  /** Any number; neighbours should differ, so no two look alike. */
  seed: number;
  /** Bright metal, dull metal, or an empty scratch. */
  tone?: "metal" | "dull" | "empty";
  /** For streaks under about 200px wide, so the grain keeps its proportions. */
  short?: boolean;
  className?: string;
};

const FILL = { metal: "fill-metal", dull: "fill-on-stone-muted opacity-45", empty: "fill-on-stone-muted opacity-20" } as const;

/** Metal rubbed on the touchstone. Decorative: say what it means in text. Needs <StreakDefs /> on the page. */
export function Streak({ seed, tone = "metal", short = false, className }: StreakProps) {
  return (
    <svg aria-hidden viewBox={short ? "0 0 100 20" : "0 0 400 20"} preserveAspectRatio="none" className={cn("h-4.5 w-full", className)}>
      <path d={short ? "M0 9 C12 3 38 3 56 4 S92 5 100 9 L98 12 C82 16 62 17 42 17 S8 17 1 13Z" : "M0 8 C40 3 120 2 210 3 S370 5 400 9 L398 12 C330 16 260 18 170 17 S30 17 1 13Z"} className={FILL[tone]} filter={`url(#rub-${Math.abs(seed) % GRAINS.length})`} />
    </svg>
  );
}

/** The grain streaks are cut with. Rendered once, in the root layout. */
export function StreakDefs() {
  return (
    <svg aria-hidden className="absolute size-0">
      {GRAINS.map((grain, i) => (
        <filter key={grain} id={`rub-${i}`} x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency="0.009 0.42" numOctaves={4} seed={grain} result="grain" />
          <feColorMatrix in="grain" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 7 0 0 -2.7" result="kept" />
          <feComposite in="SourceGraphic" in2="kept" operator="in" />
        </filter>
      ))}
    </svg>
  );
}

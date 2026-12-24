import type { TestMeta } from "@assay/views";
import { SAMPLE_FAILING } from "./sample";

const SYSTEMS = [
  { connector: "aws", name: "AWS" },
  { connector: "github", name: "GitHub" },
  { connector: "google", name: "Google Workspace" },
] as const;

/** Every check Assay runs, as a streak of metal on the stone: bright when it passes, dull when it needs work. */
export function Touchstone({ tests }: { tests: TestMeta[] }) {
  return (
    <div id="checks" className="scroll-mt-6">
      <RubFilters />
      <div className="grid gap-x-10 gap-y-10 md:grid-cols-3">
        {SYSTEMS.map((system, column) => (
          <section key={system.connector} aria-label={`${system.name} checks`} className="flex flex-col gap-3">
            <h2 className="text-h2 font-semibold">{system.name}</h2>
            <ul className="flex flex-col gap-2.5">
              {tests
                .filter((t) => t.connector === system.connector)
                .map((t, row) => {
                  const fails = SAMPLE_FAILING.some((id) => id === t.id);
                  return (
                    <li key={t.id} data-result={fails ? "fail" : "pass"} className="flex flex-col">
                      <Streak dull={fails} seed={column * 8 + row} />
                      <span className="flex justify-between gap-4 text-dense text-on-stone-muted">
                        {t.title}
                        {fails ? <span className="shrink-0 font-medium text-on-stone">Needs work</span> : null}
                      </span>
                    </li>
                  );
                })}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}

const GRAINS = [3, 11, 19, 42];

function Streak({ dull, seed }: { dull: boolean; seed: number }) {
  // Hand-rubbed: no two neighbours share a grain or a length.
  const end = 100 - ((seed * 37) % 17);
  return (
    <svg aria-hidden viewBox="0 0 400 20" preserveAspectRatio="none" className="h-4.5 w-full motion-safe:animate-rub" style={{ animationDelay: `${200 + seed * 45}ms`, maxWidth: `${end}%` }}>
      <path d="M0 8 C40 3 120 2 210 3 S370 5 400 9 L398 12 C330 16 260 18 170 17 S30 17 1 13Z" className={dull ? "fill-on-stone-muted opacity-40" : "fill-metal"} filter={`url(#rub-${seed % GRAINS.length})`} />
    </svg>
  );
}

/** Long horizontal grain cut out of the shape, so it reads as metal left on rough stone. */
function RubFilters() {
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

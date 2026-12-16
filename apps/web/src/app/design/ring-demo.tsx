"use client";

import { Button, Ring } from "@assay/ui";
import { useState } from "react";

const RUNS = [14, 17, 20, 11] as const;

/** Re-test cycles through results so the ring's settle animation can be seen. */
export function RingDemo() {
  const [run, setRun] = useState(0);
  const passing = RUNS[run % RUNS.length] ?? 0;

  return (
    <div className="flex items-center gap-4">
      <Ring value={passing} max={20} label="Controls passing" size={64} strokeWidth={5}>
        {passing}/20
      </Ring>
      <div className="flex flex-col items-start gap-1.5">
        <p className="text-body">{passing} of 20 controls passing</p>
        <Button size="sm" onClick={() => setRun((n) => n + 1)}>
          Re-test
        </Button>
      </div>
    </div>
  );
}

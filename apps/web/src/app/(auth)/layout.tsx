import { LogoMark } from "@assay/ui";
import { CircleCheck } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { StoneCanvas } from "../../components/landing/stone-canvas";

const PROMISES = ["Read-only access to your systems", "Every fix waits for your approval", "Evidence your auditor can check"];

/** One task on the left; the stone, and what you're signing in to, on the right. */
export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-dvh bg-bg lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <main className="flex flex-col items-center px-6 py-8">
        <Link href="/" className="flex items-center gap-2.5 self-start font-display text-h2 font-semibold">
          <LogoMark className="size-7" />
          Assay
        </Link>
        <div className="my-auto w-full max-w-104 py-10">{children}</div>
      </main>
      <aside aria-label="About Assay" className="relative m-2 ml-0 flex flex-col overflow-hidden rounded-card bg-stone p-12 text-on-stone max-lg:hidden">
        <StoneCanvas text="top" />
        <div className="relative flex flex-col gap-8">
          <p className="max-w-[14ch] font-display text-display-xl">Know what your auditor will find.</p>
          <ul className="flex flex-col gap-3 text-lead">
            {PROMISES.map((p) => (
              <li key={p} className="flex items-center gap-3">
                <CircleCheck aria-hidden strokeWidth={1.5} className="size-5 text-metal" />
                {p}
              </li>
            ))}
          </ul>
        </div>
      </aside>
    </div>
  );
}

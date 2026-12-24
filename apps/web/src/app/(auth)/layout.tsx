import { LogoMark } from "@assay/ui";
import Link from "next/link";
import type { ReactNode } from "react";

/** One task on the page, with the way back to what Assay is. */
export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main className="flex min-h-dvh flex-col items-center bg-bg px-6 py-8">
      <Link href="/" className="flex items-center gap-2.5 self-start font-display text-h2 font-semibold">
        <LogoMark className="size-7" />
        Assay
      </Link>
      <div className="my-auto w-full max-w-104 py-10">{children}</div>
    </main>
  );
}

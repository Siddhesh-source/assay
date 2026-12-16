import type { ReactNode } from "react";

/** Calm, centred: one card on paper. */
export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-bg px-6 py-16">
      <div className="w-full max-w-100">{children}</div>
      <p className="mt-8 text-dense text-ink-muted">Assay · SOC 2 readiness that shows its receipts</p>
    </main>
  );
}

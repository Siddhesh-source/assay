import { Button } from "@assay/ui";
import Link from "next/link";

export default function NotFound() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-bg px-6 text-center">
      <h1 className="font-display text-display">Not found.</h1>
      <p className="max-w-100 text-body text-ink-muted">
        This page doesn&apos;t exist, or your account doesn&apos;t have access to it.
      </p>
      <Button asChild>
        <Link href="/">Go to your workspace</Link>
      </Button>
    </main>
  );
}

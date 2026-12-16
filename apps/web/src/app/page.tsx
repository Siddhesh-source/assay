import { Button } from "@assay/ui";
import Link from "next/link";

export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-160 flex-col justify-center gap-4 px-6">
      <h1 className="font-display text-display">Assay</h1>
      <p className="text-body text-ink-muted">Sign-in and the app shell arrive in T2. The design system is ready to use.</p>
      <div>
        <Button asChild variant="primary">
          <Link href="/design">Open the design system</Link>
        </Button>
      </div>
    </main>
  );
}

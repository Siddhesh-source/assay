"use client";

import { Alert, Button } from "@assay/ui";

type Props = { error: Error & { digest?: string }; reset: () => void };

export default function OpsError({ error, reset }: Props) {
  return (
    <div className="flex flex-col items-start gap-4">
      <h1 className="font-display text-h1 font-semibold">Queues didn&apos;t load.</h1>
      <Alert tone="critical">
        The queue may not be installed yet: it is created when the worker first starts. Start the worker, then try again.
        {error.digest ? <span className="mt-1 block font-mono text-mono text-ink-muted">Reference {error.digest}</span> : null}
      </Alert>
      <Button onClick={reset}>Try again</Button>
    </div>
  );
}

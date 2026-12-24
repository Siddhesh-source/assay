"use client";

import { Alert, Button } from "@assay/ui";

type Props = { error: Error & { digest?: string }; reset: () => void };

export default function TrustSettingsError({ error, reset }: Props) {
  return (
    <div className="flex flex-col items-start gap-4">
      <h1 className="font-display text-h1 font-semibold">The trust page settings didn&apos;t load.</h1>
      <Alert tone="critical">
        Something went wrong on our side. Try again; if it keeps happening, send us the reference below.
        {error.digest ? <span className="mt-1 block font-mono text-mono text-ink-muted">Reference {error.digest}</span> : null}
      </Alert>
      <Button onClick={reset}>Try again</Button>
    </div>
  );
}

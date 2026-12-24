"use client";

import { Button, Card } from "@assay/ui";
import { useState } from "react";
import { AwsSteps } from "./aws-steps";
import type { IntegrationRow } from "./types";

type Props = { orgSlug: string; resume: IntegrationRow | null; onDone: () => void };

/** Connecting one AWS account from the integrations page. */
export function AwsConnect({ orgSlug, resume, onDone }: Props) {
  const [connected, setConnected] = useState(resume?.status === "active");
  return (
    <Card className="flex flex-col gap-6 p-6">
      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h2 className="text-h2 font-semibold">Connect an AWS account</h2>
          <p className="text-body text-ink-muted">
            Assay reads security settings through a read-only role you create. It never changes anything in your account.
          </p>
        </div>
        <Button variant="ghost" size="sm" onClick={onDone}>
          {connected ? "Done" : "Cancel"}
        </Button>
      </div>
      <AwsSteps orgSlug={orgSlug} resume={resume} onConnected={() => setConnected(true)} />
    </Card>
  );
}

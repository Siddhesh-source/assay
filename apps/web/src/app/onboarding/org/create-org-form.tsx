"use client";

import { suggestSlug } from "@assay/auth/slug";
import { Alert, Button, Card, Field, Input } from "@assay/ui";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { api, ApiError } from "../../../lib/client/api";

type Availability =
  | { kind: "empty" }
  | { kind: "checking" }
  | { kind: "available" }
  | { kind: "unavailable"; message: string }
  | { kind: "error" };

type SlugResponse = { slug: string; available: boolean; message?: string };

export function CreateOrgForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugEdited, setSlugEdited] = useState(false);
  const [availability, setAvailability] = useState<Availability>({ kind: "empty" });
  const [nameError, setNameError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<ApiError | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const effectiveSlug = slugEdited ? slug : suggestSlug(name);

  // Live availability, debounced; stale answers are aborted.
  useEffect(() => {
    if (!effectiveSlug) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setAvailability({ kind: "checking" });
      api<SlugResponse>(`/api/v1/orgs/slug-availability?slug=${encodeURIComponent(effectiveSlug)}`, { signal: controller.signal })
        .then((r) =>
          setAvailability(r.available ? { kind: "available" } : { kind: "unavailable", message: r.message ?? "Not available." }),
        )
        .catch((e: unknown) => {
          if ((e as Error).name !== "AbortError") setAvailability({ kind: "error" });
        });
    }, 300);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [effectiveSlug]);

  const shownAvailability: Availability = effectiveSlug ? availability : { kind: "empty" };

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitError(null);
    if (!name.trim()) {
      setNameError("Give your organisation a name.");
      return;
    }
    setNameError(null);
    if (shownAvailability.kind !== "available") return;
    setSubmitting(true);
    try {
      const { org } = await api<{ org: { slug: string } }>("/api/v1/orgs", {
        method: "POST",
        body: { name: name.trim(), slug: effectiveSlug },
      });
      router.push(`/${org.slug}/settings/members`);
    } catch (error) {
      setSubmitError(error instanceof ApiError ? error : new ApiError("internal", "Something went wrong. Try again.", null, 500));
      setSubmitting(false);
    }
  }

  const slugMessage =
    shownAvailability.kind === "checking"
      ? "Checking…"
      : shownAvailability.kind === "available"
        ? `assay.app/${effectiveSlug} is available.`
        : shownAvailability.kind === "error"
          ? "Couldn't check right now. You can still try."
          : "Lowercase letters, numbers and hyphens. 3 to 40 characters.";

  return (
    <Card className="p-6">
      <form onSubmit={submit} noValidate className="flex flex-col gap-5">
        {submitError ? (
          <Alert tone="critical">
            {submitError.message}
            {submitError.requestId ? (
              <span className="mt-1 block font-mono text-mono text-ink-muted">Reference {submitError.requestId}</span>
            ) : null}
          </Alert>
        ) : null}
        <Field id="org-name" label="Organisation name" error={nameError}>
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Acme Robotics" autoComplete="organization" autoFocus />
        </Field>
        <Field
          id="org-slug"
          label="Address"
          hint={<span aria-live="polite">{slugMessage}</span>}
          error={shownAvailability.kind === "unavailable" ? shownAvailability.message : null}
        >
          <Input
            value={effectiveSlug}
            onChange={(e) => {
              setSlugEdited(true);
              setSlug(e.target.value.toLowerCase());
            }}
            placeholder="acme-robotics"
            spellCheck={false}
            autoCapitalize="none"
            className="font-mono text-mono"
          />
        </Field>
        <div className="flex justify-end">
          <Button type="submit" variant="primary" disabled={submitting || shownAvailability.kind !== "available"}>
            {submitting ? "Creating…" : "Create organisation"}
          </Button>
        </div>
      </form>
    </Card>
  );
}

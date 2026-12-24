"use client";

import { Alert, Button, Card, Field, Input } from "@assay/ui";
import { useState, type FormEvent } from "react";
import { GitHubMark, GoogleMark } from "../../../components/brand-icons";
import { authClient } from "../../../lib/client/auth-client";

type Props = {
  next: string;
  providers: { google: boolean; github: boolean };
  initialError: string | null;
};

/** Better Auth redirect error codes, in plain words. */
const ERRORS: Record<string, string> = {
  INVALID_TOKEN: "That sign-in link has expired or was already used. Request a new one.",
  EXPIRED_TOKEN: "That sign-in link has expired. Request a new one.",
  access_denied: "Sign-in was cancelled. Try again when you're ready.",
};
const EMAIL_ERROR = "We couldn't send an email to that address, so there is no link to wait for. Try again, or tell whoever invited you.";
const DEFAULT_ERROR = "We couldn't sign you in. Try again, or use another method.";

type State =
  | { kind: "idle" }
  | { kind: "sending" }
  | { kind: "redirecting"; provider: "google" | "github" }
  | { kind: "sent"; email: string };

export function SignInCard({ next, providers, initialError }: Props) {
  const [state, setState] = useState<State>({ kind: "idle" });
  const [email, setEmail] = useState("");
  const [emailError, setEmailError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(initialError ? (ERRORS[initialError] ?? DEFAULT_ERROR) : null);
  const errorURL = `/sign-in?next=${encodeURIComponent(next)}`;
  const busy = state.kind === "sending" || state.kind === "redirecting";

  async function social(provider: "google" | "github") {
    setError(null);
    setState({ kind: "redirecting", provider });
    const result = await authClient.signIn.social({ provider, callbackURL: next, errorCallbackURL: errorURL });
    if (result.error) {
      setError(DEFAULT_ERROR);
      setState({ kind: "idle" });
    }
  }

  async function sendLink(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const value = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
      setEmailError("Enter a valid email address.");
      return;
    }
    setEmailError(null);
    setState({ kind: "sending" });
    const result = await authClient.signIn.magicLink({ email: value, callbackURL: next, errorCallbackURL: errorURL });
    if (result.error) {
      setError(result.error.status === 429 ? "Too many attempts. Wait a minute, then try again." : result.error.status >= 500 ? EMAIL_ERROR : DEFAULT_ERROR);
      setState({ kind: "idle" });
      return;
    }
    setState({ kind: "sent", email: value.toLowerCase() });
  }

  if (state.kind === "sent") {
    return (
      <Card className="flex flex-col gap-4 p-8">
        <h1 className="font-display text-h1 font-semibold">Check your inbox.</h1>
        <p className="text-body text-ink-muted">
          We sent a sign-in link to <span className="font-medium text-ink">{state.email}</span>. It works once and
          expires in 10 minutes.
        </p>
        <div>
          <Button variant="ghost" size="sm" onClick={() => setState({ kind: "idle" })}>
            Use a different email
          </Button>
        </div>
      </Card>
    );
  }

  const hasProviders = providers.google || providers.github;

  return (
    <Card className="flex flex-col gap-6 p-8">
      <div className="flex flex-col gap-2">
        <h1 className="font-display text-h1 font-semibold">Sign in to Assay</h1>
        <p className="text-body text-ink-muted">Use the account you work with every day.</p>
      </div>

      {error ? <Alert tone="critical">{error}</Alert> : null}

      {hasProviders ? (
        <div className="flex flex-col gap-2">
          {providers.google ? (
            <Button className="w-full" disabled={busy} onClick={() => social("google")}>
              <GoogleMark />
              {state.kind === "redirecting" && state.provider === "google" ? "Opening Google…" : "Continue with Google"}
            </Button>
          ) : null}
          {providers.github ? (
            <Button className="w-full" disabled={busy} onClick={() => social("github")}>
              <GitHubMark />
              {state.kind === "redirecting" && state.provider === "github" ? "Opening GitHub…" : "Continue with GitHub"}
            </Button>
          ) : null}
        </div>
      ) : null}

      <form onSubmit={sendLink} noValidate className="flex flex-col gap-3">
        {hasProviders ? (
          <div className="flex items-center gap-3 text-body text-ink-muted" aria-hidden>
            <span className="h-px flex-1 bg-line" />
            or email me a link
            <span className="h-px flex-1 bg-line" />
          </div>
        ) : null}
        <Field id="email" label="Work email" error={emailError}>
          <Input
            type="email"
            autoComplete="email"
            inputMode="email"
            placeholder="you@company.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            disabled={busy}
          />
        </Field>
        <Button type="submit" variant="primary" className="w-full" disabled={busy}>
          {state.kind === "sending" ? "Sending…" : "Email me a link"}
        </Button>
      </form>
    </Card>
  );
}

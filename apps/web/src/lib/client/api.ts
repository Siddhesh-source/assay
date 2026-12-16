"use client";

/** A failed /api/v1 call, carrying the TDD error body. */
export class ApiError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly requestId: string | null,
    readonly status: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export async function api<T>(path: string, init: { method?: string; body?: unknown; signal?: AbortSignal } = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method: init.method ?? "GET",
      headers: { "content-type": "application/json", "x-assay-request": "1" },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: init.signal,
      credentials: "same-origin",
    });
  } catch (error) {
    if ((error as Error).name === "AbortError") throw error;
    throw new ApiError("network", "We couldn't reach Assay. Check your connection and try again.", null, 0);
  }
  const body = (await response.json().catch(() => null)) as
    | (T & { error?: undefined })
    | { error: { code: string; message: string; requestId: string } }
    | null;
  if (!response.ok || !body) {
    const error = body && "error" in body && body.error ? body.error : null;
    throw new ApiError(
      error?.code ?? "internal",
      error?.message ?? "Something went wrong on our side. Try again.",
      error?.requestId ?? response.headers.get("x-request-id"),
      response.status,
    );
  }
  return body as T;
}

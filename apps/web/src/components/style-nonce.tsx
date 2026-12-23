"use client";

import { setNonce } from "get-nonce";
import { useState } from "react";

/**
 * Dialogs and drawers lock page scroll with a <style> element, which the CSP refuses without this
 * page's nonce. Only the first nonce counts: a refresh re-renders with a new one, but the browser
 * still enforces the policy the document arrived with.
 */
export function StyleNonce({ nonce }: { nonce: string | undefined }) {
  useState(() => {
    if (nonce && typeof window !== "undefined") setNonce(nonce);
  });
  return null;
}

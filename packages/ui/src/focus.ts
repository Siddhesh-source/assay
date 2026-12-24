/**
 * Visible focus ring in accent (TDD: Accessibility). Shared by every interactive primitive.
 * `outline-solid` is needed: `outline-none` sets the style that `outline-2` reuses, so without it nothing shows.
 */
export const focusRing =
  "outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-accent";

# 0015: Warm neutrals, and the next step beside its proof

Date: 2026-12-24 · Status: accepted · Replaces 0014 in the signed-in app

**Why.** The touchstone made the app's largest element a decoration: a dark slab with one
gold streak per check. It said "5/8" and not which three failed. The urgent finding got one
line, without its reason or the fix already drafted for it. Cool greys looked washed out in
light, and in dark the page and its panels were nearly the same colour.

**Decision.** The app leads with what to do next and shows the proof beside it.

- Overview: the next step with its proposed change, every check by name, and everything else
  waiting on a person. All of it fits at 1440 × 900 with eight checks.
- Findings: the list keeps the selected finding's reason and action beside it.
- Warm neutrals in both themes, with the page, panels and table heads clearly apart. The primary
  button is ink, so colour is left for state, links and selection.
- One deep green ground, `Proof`, for the change or the observed settings. It is dark in both
  themes and pins the dark theme's colours.
- Hanken Grotesk replaces Archivo: large type at a regular weight, instead of a wide bold.
- Streaks stay on the landing page and sign-in only.

**Costs.** The overview makes three more reads per load (the next finding, the open list, and the
counts, which the navigation also uses). `Ring`, `Sparkline` and `SegmentMeter` stay in
`packages/ui`, but no signed-in page uses them. The brief and its pictures are in
[docs/design](../design/dashboard-redesign.md).

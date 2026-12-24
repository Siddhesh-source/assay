# 0014: One visual idea, the touchstone, and a sidebar

Date: 2026-12-24 · Status: replaced by 0015 in the signed-in app; still applies to the landing page · Replaces the TDD's "quiet ledger" direction

**Why.** A review of all 26 screens found the app hard to scan and generic to look
at. Eight equal links ran across the top, so daily work and one-off settings
competed. Nearly every group sat in its own box, so nothing stood out. Titles
switched between a serif and a sans, and cream with a serif and indigo looks like
many other products.

**The idea.** Assayers rub metal on a dark stone and read the streak. It gives the
product its logo, its colours (silver, petrol, a little gold on brand surfaces only)
and the landing page's opening: all 18 real checks drawn as streaks.

**What changed**

| Before | Now |
| --- | --- |
| Eight links across the top | Sidebar with five pages, and one Settings entry with three tabs |
| Inter and Instrument Serif | Archivo in two widths |
| Three ring cards on the overview | Bars with one segment per check, so the count can be seen |
| Tables and sentences in cards | Tables between hairlines, on the page |
| Severity as a dot | A dot and the word |
| Forms above the list on Policies and Questionnaires | The list first, once there is one |

**Second pass, same day.** The first version was tidy but flat. The stone is now a
material the product uses, not only a logo:

- The landing page opens on a rendered stone (WebGL, `landing/stone.ts`) that a mouse can
  rub metal onto. It draws only while something moves, holds still for people who ask for
  less motion, and falls back to a plain dark surface without WebGL.
- Below it is a working sample of the product, so a visitor approves a fix before signing up.
- Overview reads as one stone plate, one streak per check. Replaces the three bars.
- `Ctrl K` or `⌘K` goes to any page.
- Shadows went from one step to four. The names are in the TDD.

**Costs.** The ring stays in `packages/ui` for the moment a control turns green, but no
page uses it today. The stone is about 250 lines of our own drawing code, kept instead of
a 3D library that would outweigh the rest of the page. The landing page is built per request, because each page needs
its own security nonce (0013).

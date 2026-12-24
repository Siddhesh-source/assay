# 0014: One visual idea, the touchstone, and a sidebar

Date: 2026-12-24 · Status: accepted · Replaces the TDD's "quiet ledger" direction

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

**Costs.** The ring stays in `packages/ui` for the moment a control turns green, but no
page uses it today. The landing page is built per request, because each page needs
its own security nonce (0013).

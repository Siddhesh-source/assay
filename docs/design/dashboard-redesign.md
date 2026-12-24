# Dashboard redesign brief

"Both dashboards" means the signed-in app in its light and dark themes. Screenshots use the
seeded demo organisation at 1440 × 900 and 390 × 844.

## Who it's for and what they do

A founder or engineer at a 10 to 100 person company, a few times a week, between other work.
They ask: *what do I need to do, and are we getting closer?* Typical data is 8 to 25 checks, 0 to
50 open findings, 12 policies, and evidence that grows by hundreds of rows a month. An auditor
reads the evidence and controls, slowly and in detail. So the overview is for deciding, findings
for triage, and evidence for reading.

## What is wrong today

![Overview before](images/before-overview.png)
![Overview before, dark](images/before-overview-dark.png)
![Findings before](images/before-findings.png)
![Evidence on a phone before](images/before-evidence-phone.png)

1. The largest thing on the overview is decoration.
2. The most urgent item has no reason beside it, and doesn't say a fix is already drafted.
3. "5/8" never says which three. Policies and answers waiting for a person don't appear.
4. Cool greys on white wash out in light; in dark, page and panel are nearly the same colour.
5. Two sizes of type do all the work.
6. Findings leaves most of the screen empty and hides the reason behind a click.
7. On a phone, evidence scrolls sideways by 289px.

## References and what we take

| Product | Idea that fits | What we leave |
|---|---|---|
| [Gather](https://www.gatherhq.com/) | Large regular-weight type, warm neutrals, one panel split into data and "what to do" | Marketing scale; all-caps labels |
| [Mercury demo](https://demo.mercury.com/) | Figure and history in one panel; row detail beside a readable list; counts in navigation | Quick-action pills |
| [Linear's refresh](https://linear.app/now/behind-the-latest-design-refresh) | Navigation dimmer than the work; warmer neutrals | Its density |
| [Plausible](https://plausible.io/plausible.io) | Plain chart, few gridlines, hairlines instead of cards | Six equal figures |
| [Vanta](https://www.vanta.com/resources/vantas-new-look-a-customer-based-redesign), [Drata](https://drata.com/blog/new-drata-experience) | Showing what needs action first | Percentage tiles, which hide what failed |

Every source, the landing page's included, is listed in [sources.md](sources.md).

## First version, and why it changed

A quick mock of the overview in both themes showed four problems:

- The page title (40px) and the task (28px) competed. **Now** the title is 28px and the task 34px.
- Every panel had the same tan header band, a beige wash in place of a grey one. **Now** only the
  task and table heads are toned; other panels are plain white with a title.
- Nothing had depth. **Now** the proof (the proposed change, or what the check saw) sits on a deep
  green ground. It is the one strong colour area, and it is information.
- "3 checks stand between you and a clean scan" is wordy and wrong when one check has many
  findings. **Now** it says "3 of 8 checks need work".

Two ideas were cut: summary tiles over every table (they repeat the navigation counts) and a
theme switch (the operating system setting already drives it, and it isn't what was asked).

## Direction

**Do the next thing, with the proof beside it.** The same shape repeats: list or task on the left,
proof on the right.

### Colour

| Token | Light | Dark | Use |
|---|---|---|---|
| `rail` | #F1EEE6 | #0A0908 | Navigation |
| `bg` | #F8F6F1 | #0F0E0C | Page |
| `surface` | #FFFFFF | #1B1916 | Panels |
| `band` | #F4F1EA | #24211D | Table heads, wells, hover |
| `line` / `line-strong` | #E5E0D5 / #CBC4B5 | #322E28 / #4D483F | Edges / control edges |
| `ink` / `ink-muted` | #1B1A17 / #645F55 | #F4F0E7 / #ABA497 | Text; `ink` fills the primary button |
| `accent` | #0D5C63 | #83CBC6 | Links, focus, selection, chart line |
| `stone` | #152E2C | #152E2C | The proof pane; shared with the logo, landing page and sign-in |
| `pass` `warn` `critical` | #17704A #855000 #B03A20 | #6FCF9A #E9B25C #FF8A70 | Status only, always with a word or shape |

### Type

Hanken Grotesk for everything, JetBrains Mono for code and hashes. Focus 34/40, title 28/34 and
figures 52/52 at weight 450 with tight tracking; section 16/22 at 600; reading text 15/24; body
14/20; dense 13/18.

### Space and components

- 8px rhythm: 24px inside panels, 20px between, 32px under the title. Radii 8 (controls), 12
  (panels). Panels have an edge and a very soft shadow; only overlays float.
- Buttons 36px, small 32px; primary is ink. Statuses are tinted chips with a dot and a word.
- Tables: white panel, toned head, 48px rows, dates and counts right-aligned, selected row marked
  by tint and a bar. On a phone, columns fold under the row's title.
- The drawer is an inset panel with a clear edge. Empty states say what belongs here and offer the
  one action, without artwork.

### Layouts

```
Overview                                   Findings
┌rail┬ 3 of 8 checks need work   [Scan] ┐  ┌rail┬ Findings            [filters] ┐
│    │┌ task + reason ──┬ proof ───────┐│  │    │┌ rows ──────────┬ selected ──┐│
│    ││ [Review the fix]│ diff on deep ││  │    ││▌Bucket…    High│ why, action ││
│    │└─────────────────┴──────────────┘│  │    ││ Database…  High│             ││
│    │┌ 5/8 + 14 days ────┬ also waiting┐│  │    │└────────────────┴─────────────┘│
│    ││ every check, named│ on you      ││  Evidence: records left, chain right.
└────┴┴───────────────────┴─────────────┴┘  Phone: one column, same order.
```

## Done when

1. At 1440 × 900 the overview shows the task, its reason, its proof, the primary action, every
   check by name (up to 8) and what else is waiting, without scrolling.
2. Each screen has at most one filled button in view.
3. No decorative strips remain anywhere in the signed-in app.
4. Text meets 4.5:1 on every surface it sits on, in both themes, checked by a test; axe finds nothing.
5. No page scrolls sideways at 390px with real data, checked by an end-to-end test.
6. Everything works by keyboard: move, open, act, close, with a visible focus ring.
7. Loading, empty, error, hover, focus and selected states exist in both themes.
8. The existing end-to-end workflows still pass.
9. Before and after, same data and size, differ in composition and type, not only in colour.

## After

Same data and window sizes as the pictures above.

![Overview after, light](images/after-overview-light.png)
![Overview after, dark](images/after-overview-dark.png)
![Findings after, light](images/after-findings-light.png)
![Findings after, dark](images/after-findings-dark.png)
![A finding after, dark](images/after-finding-dark.png)
![Evidence after, light](images/after-evidence-light.png)
![Evidence on a phone after](images/after-evidence-phone.png)

A second review of the built screens found and fixed:

- Focus rings were invisible on every control, in both themes. axe doesn't check this, so an
  end-to-end test now does.
- Opening a finding put focus on Close, as if it were the suggested action.
- Long setting names ran out of their panel on a phone.
- The loading state of Members scrolled sideways at 320px.
- Settings panels stretched to match the text beside them, leaving an empty block.
- The chart had no scale.

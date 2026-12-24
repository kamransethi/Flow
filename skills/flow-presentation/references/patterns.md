# Pattern index

Every slide pattern in `assets/pattern-library.html`, how to find it fast, and how to pick one. The library order means nothing; pick by what the slide has to prove.

## Contents

- [Finding a pattern](#finding-a-pattern)
- [Pick by claim](#pick-by-claim)
- [Catalogue](#catalogue): every pattern by family, with its limits
- [Composing a layout](#composing-a-layout): when no pattern fits
- [Building blocks](#building-blocks): parts used inside any pattern

## Finding a pattern

Don't read the whole library (about 110 KB). Use the tool, which reads it for you:

| To | Run |
|---|---|
| List every pattern with its use | `node <skill folder>/scripts/deck.cjs list` |
| Read one or a few patterns' markup | `node <skill folder>/scripts/deck.cjs show bar-chart matrix-2x2` |
| Start a deck from the approved outline's first two slides | `node <skill folder>/scripts/deck.cjs new deck.html title-plain exec-summary --title "…"` |
| Add the rest, in outline order | `node <skill folder>/scripts/deck.cjs add deck.html big-number bar-chart …` |

Without Node, search the library for `PATTERN <id> |`: each slide starts with `<!-- PATTERN <id> | <family> | <use> -->` and is the `<section … data-pattern="<id>">` after it. Most patterns' CSS sits under a `/* ── <id> ── */` comment in the `<style>`; diagrams and charts share the SVG diagram and chart blocks.

## Pick by claim

Decide what the slide's title claims, then pick from the row. Prefer the first pattern; use the others for variety or when the evidence fits them better.

| The slide's claim is about… | Patterns |
|---|---|
| What we recommend and why, up front | `exec-summary`, `scqa` |
| Why this matters; the one line to remember | `statement`, `big-number` |
| What is wrong today | `three-columns`, `before-after`, `scqa` |
| What changes, compared with today | `before-after`, `comparison-table` |
| Principles, needs, benefits, requirements | `icon-rows`, `numbered-list` |
| A sequence of steps or phases | `chevron-chain`, `process-diagram`, `checklist-path` |
| Who does what, and the handoffs | `swimlane`, `team` |
| A rule with branches (triage, eligibility, escalation) | `decision-tree` |
| A loop that repeats (operating rhythm, feedback) | `cycle` |
| Where the work sits in a bigger system | `process-diagram`, `facts-row` |
| What the product or screen does | `annotated-screen`, `split-image`, `spotlight` |
| Everything it does, in one view | `bento`, `icon-rows` |
| One result that carries the case | `big-number` |
| Several headline numbers (a scorecard) | `metric-panel`, `facts-row` |
| A trend or a comparison across categories | `bar-chart` |
| Growth or change over time | `line-chart`, `timeline` |
| What people said | `quote` |
| Choosing between options | `option-cards` (two or three, needing words), `comparison-table` (up to six, short cells) |
| Priority, positioning, likelihood × impact | `matrix-2x2` |
| How we got here, or milestones ahead | `timeline` |
| A delivery plan across workstreams | `roadmap` |
| Safeguards and controls | `numbered-list`, `icon-rows` |
| Configuration, code, how teams adopt it | `code-panel` |
| What is done and what remains | `checklist-path` |
| Who is accountable | `team` |
| What you need from this audience | `the-ask` |
| Opening the deck | `title-plain` (no screens), `title-hero` (real product screens) |
| What the session covers; a new part begins | `agenda`, `section-break` |

## Catalogue

Limits keep a slide readable at a distance. Over a limit, split the slide or pick another pattern; never shrink the type.

### Openers

| id | Use for | Limits | Key classes |
|---|---|---|---|
| `title-hero` | Opening with real product screens | Name ≤ 2 words at 96px; four stats; two screens, two tags | `s-title`, `.l`, `.v`, `.stats`, `.by`, `.r` › `win back` / `win front`, `.tag` |
| `title-plain` | Opening without screens: board, strategy, policy, status | Title ≤ 2 lines at 62px; three `.by` items (presenter, date and forum, classification) | `s-cover`, `.rings`, `.in`, `.v`, `.by` |
| `agenda` | Parts of a long session, with times | Four or five rows; one `.cur` | `.agenda` › `.a` (`.n`, `h3`, `p`, `.t`) |
| `section-break` | A new part, or the appendix | One line of lede; up to four chips | `slide dark s-sec`, `.in`, `.secn`, `.next` › `.chip` |
| `exec-summary` | Answer first: recommendation, ask and reasons | Four reasons, each pointing to a slide | `.exec`, `.ans` (`.tg`, `h3`, `p`, `.ask`), `.why` › `.w` (`.num`, `h3`, `p`, `.ref`) |
| `scqa` | Situation, complication, question, answer | Four columns, one sentence each; the answer `.hi` | `.scqa` › `.s` (`.ltr`, `.tg`, `h3`, `p`) |
| `statement` | One sentence, speaker-led | Title ≤ 3 lines at 50px; one lede; at most one per six slides | `s-stmt`, `.in`, `aside.notes` |

### Context and problem

| id | Use for | Limits | Key classes |
|---|---|---|---|
| `three-columns` | The problem in three parts, each with its answer | Three columns; one sentence each | `.gapc` › `.col` › `.vis` (`chip badge`), `.tx` (`h3`, `p`, `.art`), then `.note` |
| `before-after` | Today against the future, row by row | Four rows; same aspects on both sides | `.ba` › `.side` / `.side.af` (`.hd`, `.row` › `b`, `span`), `.mid` |
| `icon-rows` | Principles, needs, benefits | Four or six items in two columns; one `.hi` | `.irows` › `.ir` (`.ic` › inline `svg`, `h3`, `p`) |

### Process and flow

| id | Use for | Limits | Key classes |
|---|---|---|---|
| `process-diagram` | A flow and where the work sits in it | Five boxes; three cards; one `.gate` box, one `.hi` card | `.wash` › `svg.diagram.dg` (`.box`, `.gate`, `.ext`, `.arr`, `.loop`), `.legend`, `grid g3` |
| `chevron-chain` | Phases or stages, executive view | Four or five chevrons, one line each; three cards | `.chev` › `.cv` / `.cv.hi` (`.tg`, `h3`, `p`), `grid g3` |
| `swimlane` | Who does what across stages | Three or four lanes, five stages, six to eight steps | `.lanes` › `.h`, `.ln`, `.act` / `.act.hi` placed with `grid-column` / `grid-row` |
| `decision-tree` | Branches on explicit questions | One root, one or two questions, up to four outcomes | `.wash` › `svg.dg` (`.box.gate` for questions, `.box.solid` for the outcome that matters, `.cap` branch labels) |
| `cycle` | A recurring loop | Five nodes, one-word labels; three points | `svg.dg` (`.ring`, `.box`, `.box.solid` centre), `.gate-list` |

### Product and screens

| id | Use for | Limits | Key classes |
|---|---|---|---|
| `annotated-screen` | Touring one real screen | Five pins at most six; one sentence each | `.split`, `.win` › `.shot.ar` › `.pin`, `.legend-list` › `.it` |
| `bento` | A feature overview | Five tiles, each a crop | `.bento` › `.tile.big` + four `.tile` (`.im`, `.cap`) |
| `spotlight` | The showpiece, on a dark slide | Three KPIs, four points | `slide dark`, `.gstage` › `.main` (`win dk`, `win dk inset`), `.gside` (`.k`, `.pt`) |
| `split-image` | One image carries the slide | Three points; one caption | `s-bleed`, `.pts` › `.pt`, `.img` (`img`, `.cap`) |

### Evidence and data

| id | Use for | Limits | Key classes |
|---|---|---|---|
| `big-number` | The single most important result | One number; three points | `.claim` › `.big` (`sup`), `.say`, `.dayb`, `.pts` |
| `metric-panel` | A scorecard | Three or four KPIs; one `.hi`; one note | `.kpis` › `.kpi` (`.n` › `small`, `h3`, `p`, `.chip`) |
| `bar-chart` | Comparison or trend by category | Three to seven bars; one `.hi`; three takeaways | `svg.chart` (`.bar`, `.val`, `.cat`, `.gl`, `.base`), `.pts` |
| `line-chart` | Change over time | One series, up to 13 points, two annotations | `svg.chart` (`.area`, `.ln`, `.dot`, `.ann`, `.end`) |
| `facts-row` | Scale, effort, method | One diagram, five facts | `.wash` › `svg.dg`, `.facts` › `.fact` (`.n`, `.t`) |
| `quote` | What a named person said | One quote ≤ 45 words; two cards | `.qt` › `blockquote`, `.who` (`.av`), `.ctx` › `.card` |

### Decision

| id | Use for | Limits | Key classes |
|---|---|---|---|
| `comparison-table` | Options or before/after in short cells | Six rows, five columns; one `tr.hi` | `table.t.roomy-t`, `.chip`, `.note` |
| `option-cards` | Two or three options that need words | Three pros/cons each; cost and timing line | `.opts` › `.opt` / `.opt.rec` (`.hd`, `h3`, `p`, `ul` › `li.pro` / `li.con`, `.cost`) |
| `matrix-2x2` | Priority, positioning, risk | Four quadrants, up to eight items; three points | `.mxw`, `.mx` › `.q` / `.q.hi`, `.it` (% `left`/`top`), `.ax.x`, `.ax.y`; `.gate-list` |

### Plan and delivery

| id | Use for | Limits | Key classes |
|---|---|---|---|
| `timeline` | History or a roadmap of milestones | Six to nine milestones; the last `.cur`; every other one with a `.th` thumbnail at most | `.tl` › `.axis`, `.m.up` / `.m.dn` (`.stem`, `.dot`, `.c`). With `count` milestones, milestone `k` (from 0) sits at `left = k × (1192 − 226) ÷ (count − 1)` px |
| `roadmap` | Workstreams across quarters | Four or five workstreams, four columns; one `.hi`; dependencies `.ext` | `.rm` › `.h` / `.h.now`, `.ws`, `.b` placed with `grid-column` / `grid-row` |
| `numbered-list` | Controls, principles or steps beside the screen that shows them | Four items; one `.hi`; three lettered pins | `.split`, `.crop` › `pin n`, `.pin-key`, `.gate-list` › `.g` |
| `code-panel` | Configuration, commands, adoption | Eight lines of code; three cards of three bullets | `.tree` (`.ti`, `.in1`, `.y` `.h` `.gr` `.c`), `grid g3 roomy` |
| `checklist-path` | Readiness: done and what remains | Five or six checks; three steps, the next `.go` | `.split`, `.ok`, `.path` › `.st` |
| `team` | Who is accountable | Four people; one `.hi`; one note | `.team` › `.person` (`.av`, `h3`, `.role`, `p`) |

### Close

| id | Use for | Limits | Key classes |
|---|---|---|---|
| `the-ask` | What you need from the audience; or the summary and next steps | Three asks; one reassurance line. Remove `.ghost` when there is no screen to fade behind | `s-ask`, `.ghost`, `.in`, `.steps` › `.st` (`.n`, `h3`, `p`), `.foot` |

## Composing a layout

When the claim needs a shape no pattern has (a funnel, a map, a stack of layers, a calendar):

1. Start from the pattern whose frame is closest, keep its kicker, `h1`, `.body` and footer.
2. Build the body from the building blocks below and inline SVG; draw with the diagram classes so it matches.
3. Put new CSS in a `/* ── deck: <name> ── */` block before `/* ── Progress bar ── */`, using only `:root` tokens and the type sizes in `design-system.md`.
4. Keep the visible text as text: HTML elements, or `<text>` inside inline SVG.
5. Say in the outline row which pattern it is based on (`composed from process-diagram`).

## Building blocks

Used inside any pattern: `.card` (with `.tg`, `h3`, `p` or `ul`; `.card.hi`), `.chip` (`.g` gold, `.t` teal, `.r` red), `.note` (gold-edged summary line), `.num` (navy number disc), `.av` (initials disc), `.pts` › `.pt` (gold-edged points), `.gate-list` › `.g` (numbered rows), `grid g2` / `g3` / `g4`, `.split` (set `grid-template-columns` inline), `.wash` (soft panel behind a diagram or chart), `.win` and `.crop` (screen frames), `.pin` and `.pin.n`, `.legend`.

# Storylines, titles and copy

How to turn the brief into an outline: which arc fits the purpose, how many slides, how dense, and how every title and line reads.

## Contents

- [Arcs by purpose](#arcs-by-purpose)
- [Density: live or read](#density-live-or-read)
- [Length](#length)
- [Titles and copy](#titles-and-copy)
- [Regulated and sensitive decks](#regulated-and-sensitive-decks)

## Arcs by purpose

An arc is the order of the argument, not a list of slides. Each step can take one slide or several, and a short deck merges steps. The patterns in brackets are common choices, not rules: pick each slide's pattern by its claim (`patterns.md` § Pick by claim).

| Purpose | Arc |
|---|---|
| **Decision or approval** (committee, board, funding) | Answer first. Title (`title-plain`) → the recommendation and the ask (`exec-summary` or `scqa`) → why now: the cost of doing nothing (`big-number`, `before-after`) → options and why this one (`option-cards`, `comparison-table`) → evidence it works (`metric-panel`, `bar-chart`, `quote`) → risks and controls (`numbered-list`, `matrix-2x2`) → plan and owners (`roadmap`, `team`) → the ask (`the-ask`) |
| **Inform or update** (status, quarterly results) | Headline first. Title → what changed, in one view (`metric-panel`) → progress against plan (`roadmap`, `timeline`) → results (`bar-chart`, `line-chart`) → issues and risks (`comparison-table`, `matrix-2x2`) → decisions needed, if any → next steps (`checklist-path`, `the-ask` as summary) |
| **Persuade or pitch** (a new idea, a product) | Problem first. Title (`title-hero` with real screens, or `title-plain`) → the problem the audience recognises (`three-columns`, `statement`) → the idea (`process-diagram`, `before-after`) → what it looks like (`annotated-screen`, `bento`, `spotlight`) → proof (`big-number`, `quote`) → why us, why now → the ask |
| **Teach or onboard** | Outcome first. Title → what you'll be able to do (`icon-rows`) → agenda for long sessions (`agenda`) → the concepts in order, each a part (`section-break`, `process-diagram`, `annotated-screen`) → the steps (`chevron-chain`, `checklist-path`) → reference (`comparison-table`, `code-panel`) → where to get help (`the-ask` as summary, or `team`) |
| **Architecture or design review** | Title → where it fits (`process-diagram`) → the parts (`bento`, `annotated-screen`) → how data or requests flow (`swimlane`, `decision-tree`) → controls (`numbered-list`) → options considered (`comparison-table`) → under the hood (`code-panel`) → open questions and decisions needed |
| **Document to deck** | Use the arc of the document's purpose. One slide per claim the document makes, not per heading; the document's numbers and their sources go into the outline's evidence column |

Rules for every arc:

- The first slide opens the deck (`title-plain` or `title-hero`); the last one says what happens next (`the-ask`, or `checklist-path` for an update). Everything between follows the argument.
- Say the answer early when the audience must decide: on slide 2 or 3, not at the end.
- One claim per slide. A slide with two claims becomes two slides.
- Neighbouring slides use different patterns. One dark slide (`spotlight`, `section-break`) in every six to eight changes the rhythm.
- An appendix after the ask holds detail someone may ask for; open it with a `section-break`.

## Density: live or read

From round 1's setting answer.

| Setting | Slides | Per slide |
|---|---|---|
| **Presented live** | More slides, fewer words | One idea; titles and visuals carry it; `statement`, `big-number`, `section-break` welcome; body text on the low side of each pattern's limits; speaker notes in `aside.notes` |
| **Read on its own** | Fewer, self-contained slides | Every slide makes sense without a speaker: a lede where the title needs context, sources in every footer, structured patterns (`exec-summary`, `comparison-table`, `metric-panel`, `option-cards`); no `statement` slides |
| **Both** | Build for reading | Keep slides self-contained and put the spoken version in the notes |

Never let a reading deck become a document pasted onto slides: when a slide passes its pattern's limits, split it.

## Length

| Answer | Slides | Typical shape |
|---|---|---|
| Short | 5–8 | Title, answer, two or three proof slides, the ask |
| Standard | 9–14 | The full arc, one slide per step |
| Long or workshop | 15+ | Parts opened by `section-break`, an `agenda`, an appendix |

About two minutes per slide when presented. The length is what the user chose; don't pad a short deck or cram a long one.

## Titles and copy

**Every `h1` is a full-sentence claim, not a topic** (the assertion-evidence method). "Teams on Beacon name an owner 41% faster." not "Results". Someone reading only the titles gets the argument.

- Two clauses, the second in `<em>`: the setup in ink, the payoff in the accent colour. "Every decision on an incident <em>has a name next to it.</em>" Use `<em>` once per title, on the part you want remembered.
- At most two lines at 28px, about 110 characters. Sentence case, a full stop at the end.
- The **kicker** is the topic in one to three words ("The gap", "Controls", "Results"). It is what the title would have been if it were a topic.
- The **lede** is one sentence of context or scope, only when the title needs it. Most slides have none.
- The **footer** on every slide but the title: `<span class="src">` says where the evidence came from ("Source: incident records, June – October 2026, severity 1 and 2 only"; "Screenshot: Beacon 2.4 on a demo incident"), and `<span class="pg">` is the slide number.

**Body copy is short, concrete and plain.**

- Card, tile and point titles are 3–7 words and say the benefit ("Owners come from the rota"), not the feature name alone.
- Card and point text is one sentence, about 25 words at most. If it needs two, the slide has too much on it.
- Use real numbers with units and dates ("11 min", "since June", "212 services"). Round only when the source does. Every number on a slide is traceable to its footer and the outline file.
- Name things the audience knows: their teams, their tools, their process. Say what changes for them.
- No hype words ("revolutionary", "seamless", "cutting-edge", "leverage", "unlock"), no exclamation marks, no emoji. Write characters directly (’ — · → ✓ ×).
- One highlight per slide: one `card hi`, one `g hi`, one `tr hi`, one `.cur` milestone, one `.go` step, one `.rec` option. If everything is highlighted, nothing is.
- No process words on slides: never "preview", "draft layout", "option A" as a label for a style, a pattern name or the brief's wording ("for executives") unless the user wants that exact text.

## Regulated and sensitive decks

When round 2 named a review, a classification or confidential data:

- Put the classification on the title slide (`title-plain` has a `.by` item for it) and, if the user asks, in every footer.
- Use demo or aggregated data in screenshots; never client, customer or personal data.
- Mark forward-looking numbers as estimates in the text ("estimated", "planned") and give their basis in the footer.
- Quotes only from named people who agreed to be quoted; otherwise attribute to a role and say it is paraphrased.
- Keep the outline file: it records the source of every number for the reviewer.

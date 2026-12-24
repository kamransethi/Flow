---
name: flow-presentation
description: Plan and build HTML slide decks that people can edit afterwards in the Flow Outline. Asks about purpose and audience first, agrees the outline and the layout of every slide with the user, then builds one self-contained .html file from a pattern library. Use when asked for a presentation, slide deck, briefing or pitch as HTML.
metadata:
  generated-by: flow-editor
  content-hash: 4ad9bfe643cd
  extension-version: "2026.11.1502"
---

# Flow presentations

Build a deck the way a good analyst does: understand who it is for and what it must achieve, agree the storyline and the shape of every slide with the person asking, and only then design and build it. The result is one HTML file that reads like a designed briefing and that people can touch up later without you: in Flow, **Open in Flow outline** lists every piece of text in the file as a field, one group per slide, next to a live preview, and changes only the characters someone edits.

## Rules that are never skipped

1. **Ask before you plan, agree before you build.** Run every step of the wizard below, in order, every time. Even with a detailed request, ask both rounds of brief questions: the answers decide the storyline, and a wrong storyline is the costliest mistake a deck can have. No deck file exists before gate 3.
2. **The pattern library is a vocabulary, not a deck.** `assets/pattern-library.html` holds 35 slide patterns grouped by family. Its order, its slide count and its text mean nothing for your deck. Choose each slide's pattern from what that slide has to prove (`references/patterns.md`), use only the patterns the outline needs, and repeat or skip patterns freely.
3. **Every word comes from the user's material.** Never invent a number, a quote, a name, a date or a source. When the evidence for a slide is missing, the outline says "needs input" and you ask for it. No text from the library may survive in a deck; `scripts/deck.cjs check` finds it.
4. **One question round per message.** Use the host's structured question tool when it has one (for example the `question` tool in OpenCode); otherwise ask in one message with numbered questions and lettered options. Each question offers two to four options plus a free answer, and puts the option the context points to first, marked "(recommended)", with one line on why.

## Contents

- [The wizard](#the-wizard): the eight steps and four gates
- [The outline file](#the-outline-file): what gate 2 approves
- [Editing a deck that exists](#editing-a-deck-that-exists)
- [The contract](#the-contract): rules the Flow outline and preview depend on
- [Before you hand it over](#before-you-hand-it-over)
- References, read when the step says so: `references/storylines.md` (arcs, titles, copy, density), `references/patterns.md` (the pattern index), `references/design-system.md` (stage, tokens, type, screens, diagrams, charts)

## The wizard

Copy this checklist into your reply at the start and tick it off as you go:

```
Deck progress:
- [ ] 0 Path chosen
- [ ] 1 Context read
- [ ] 2 Brief round 1 answered (purpose, audience, setting, length)
- [ ] 3 Brief round 2 answered (ask, message, evidence, constraints)
- [ ] 4 Gate 1: brief confirmed
- [ ] 5 Gate 2: outline approved
- [ ] 6 Gate 3: look approved on two real slides
- [ ] 7 Deck built
- [ ] 8 Checked and handed over
```

### 0. Choose the path

| The request | Path |
|---|---|
| A new deck from a topic, notes, a repository or data | The full wizard |
| Turn a document (Markdown, a paper, a PowerPoint outline) into a deck | The full wizard; the document is the context for step 1 and the source of the outline |
| Change a deck that exists | [Editing a deck that exists](#editing-a-deck-that-exists) |

### 1. Read the context, silently

Read everything you were given or pointed to: the selection, open files, the documents, the repository's README, changelog, docs and data. Note the facts you can use, each with where it came from, and what is missing. Write nothing yet and don't summarise it back; it feeds the recommended options in steps 2 and 3.

### 2. Brief, round 1: what kind of deck

Ask these four together.

| Question | Options (adapt the wording to the context) |
|---|---|
| **Purpose.** What should this deck achieve? | Get a decision or an approval · Inform or update (status, results) · Persuade or pitch an idea · Teach or onboard |
| **Audience.** Who will see it? | Executives or a committee · Peers or technical teams · Business partners or clients · A broad internal audience |
| **Setting.** How will it be used? | Presented live, with a speaker · Read on its own (pre-read, email) · Both: presented, then circulated |
| **Length.** How long? | Short: 5–8 slides, about 10 minutes · Standard: 9–14 slides, 20–30 minutes · Long: 15 or more, or a workshop |

### 3. Brief, round 2: what it must say

Write this round from the round 1 answers and the context; don't reuse generic wording. Draft real candidates so the user can pick or correct rather than write from nothing.

| Question | Options |
|---|---|
| **The ask or outcome.** After the deck, what should this audience do or know? | Two or three specific candidates drafted from the context ("Approve two quarters of funding for…", "Agree the joining order for…", "Know what changes for their team on…") |
| **The message.** Which sentence must they remember? | Two or three one-sentence claims drafted from the context, each something that can be true or false |
| **Evidence.** What can the deck show? (multi-select) | Numbers with a known source · Real screens or photos · Quotes the person agreed to · Process or architecture facts for diagrams |
| **Constraints.** What applies? (multi-select) | Confidential or client data stays out · Needs a compliance, legal or risk review · A classification marking (Internal, Confidential) · Our own brand colours, not the Flow default |

Add a fifth question only when the answers so far leave a gap that changes the storyline (a deadline, a named decision-maker, a sensitive history). If the user picked evidence types you haven't seen, ask for the files, numbers or screens in the same message.

### 4. Gate 1: confirm the brief

Show the brief in this shape and ask one question, **Is this brief right?** with the options *Yes, plan the outline* and *Change something*.

```
Deck:        <working title>
For:         <audience>, who know <…> and care about <…>
Setting:     <live / read / both>, <N> slides, about <M> minutes
Ask:         <what they should do or know afterwards>
Message:     <the one sentence>
Evidence:    <what exists, from where>; missing: <…>
Constraints: <confidentiality, review, classification, brand>
```

### 5. Gate 2: agree the outline

Read `references/storylines.md`, pick the arc that fits the purpose, and read `references/patterns.md` to choose each slide's pattern by what the slide must prove. Write the outline file ([The outline file](#the-outline-file)) next to where the deck will go, then show it in the chat: the titles in order with each slide's pattern, the open questions, and any slide whose evidence is missing.

Ask: **Does this outline work?** with the options *Approve the outline* · *Change slides or their order* · *Change the storyline* · *Change how slides are laid out*. Revise the file and ask again until the user approves. Set the file's status to `Approved <date>`. Nothing in the outline changes after this without the user agreeing.

### 6. Gate 3: agree the look on two real slides

Propose one theme: the Flow default (navy and gold) unless round 2 asked for the user's brand, in which case change only the `:root` tokens (`references/design-system.md` § Tokens). Then build the first two slides of the approved outline as the real deck file:

```
node <skill folder>/scripts/deck.cjs new <deck>.html <pattern of slide 1> <pattern of slide 2> --title "<deck title>"
```

Replace every word on both slides with the real content, capture or place their screens, and open the deck (`#1`, `#2`). These are slides of the finished deck, not samples: no "preview", "option", theme or pattern names on them. Ask: **Is this the right look?** with *Build the rest in this style* · *Adjust it (colour, density, emphasis)*. Adjust and show again until approved.

### 7. Build the deck

Add the remaining slides of the outline, in its order, after the two approved ones:

```
node <skill folder>/scripts/deck.cjs add <deck>.html <pattern of slide 3> <pattern of slide 4> …
```

`node <skill folder>/scripts/deck.cjs show <id>` prints one pattern if you want to read it first. Then, slide by slide:

- Write the title, kicker and body from the outline row. Every slide's title is its claim (`references/storylines.md` § Titles and copy).
- Fit the pattern to the content: delete cards, rows, pins or tiles you don't need, change grid column counts, swap a screenshot for an inline SVG diagram. A pattern is a starting structure, not a form to fill. Never leave a slot filled with filler to keep the layout.
- When no pattern fits, compose the slide from the building blocks (`references/patterns.md` § Composing a layout) and put its CSS in a `/* ── deck: <name> ── */` block that uses only the tokens.
- Replace every `.ph` placeholder with a real screen (`references/design-system.md` § Screens), or choose a pattern without one.
- For a deck presented live, put what the speaker says in `<aside class="notes">` inside the slide; it never shows, and the Flow outline lets people edit it.

### 8. Check and hand over

Run [Before you hand it over](#before-you-hand-it-over). Set the outline file's status to `Built <date>`. Tell the user where the deck and its outline are, how many slides it has, and that they can fix wording with **Open in Flow outline** (editor title bar, or the Explorer context menu on the `.html` file) without breaking the layout.

## The outline file

`<deck-name>.outline.md`, next to the deck. It is the plan the user approves, the record of where every number came from, and the reference when someone asks for changes later.

```markdown
# <Deck title>: outline

Status: Draft | Approved <date> | Built <date>

## Brief

<the gate 1 brief>

## Slides

| # | Kicker | Title (the claim) | Evidence and source | Pattern | Why this pattern |
|---|---|---|---|---|---|
| 1 | Q4 review | One record for every incident, by April. | Brief | title-plain | Committee paper, no product screens |
| 2 | Summary | Extending the platform is the fastest safe way to one record. | Options paper, Oct 2026 | exec-summary | Decision deck: answer first |
| 3 | Results | Owners are named 41% faster. | Incident records Jun–Oct 2026 | big-number | One result carries the case |
| 4 | … | … | needs input: monthly figures | bar-chart | A trend over five months |

## Open questions

- <what you still need from the user, and which slide it blocks>
```

Read the titles column alone, top to bottom: it must tell the whole argument. Neighbouring rows use different patterns; there is one dark slide (`spotlight`, `section-break`) in every six to eight.

## Editing a deck that exists

Read the deck and its `.outline.md` if there is one. Keep its theme and its patterns.

- **Wording, numbers or a screenshot on existing slides:** make the change, run `deck.cjs check`, and say what changed.
- **Adding, removing, reordering or restructuring slides:** show the changed outline rows first and ask for approval (gate 2 for the change only), then edit. Update the outline file. Add slides with `deck.cjs add`, then move them into place.
- **A deck that isn't in this format** (no `<section class="slide">`, text built by script): say so, and offer to rebuild it through the full wizard rather than forcing it.

## The contract

1. **One self-contained file.** Inline `<style>` and `<script>`. Images go in a folder next to the deck, named after it, with relative paths (`q3-briefing/hero.webp`), or as `data:` URIs. No CDN scripts, web fonts or remote images: the Flow preview loads nothing from the network, and the deck must work offline on a locked-down laptop.
2. **One `<section class="slide">` per slide**, in order, all siblings inside `#stage`. Put a `<!-- N pattern -->` comment before each so a diff reads like a table of contents (`deck.cjs` writes them). Keep `data-pattern` on each section. Don't nest slides and don't use `<section>` or `<article>` for anything else: the outline treats each one as a group.
3. **Exactly one `<h1>` per slide, and no heading before it.** The outline names each slide group after the first heading ("6 · Every service an incident touches, and who owns it."). An optional `<div class="kicker">` goes above it and an optional `<p class="lede">` below it.
4. **Every visible word is text in the markup.** Never build slide text in JavaScript (`innerHTML`, templates, JSON rendered at load), in CSS `content:`, in `<canvas>`, in `title`/`data-*` attributes shown by script, or as an image of text. The outline only sees text nodes in the file. CSS `content:` is fine for decoration (the kicker dash, the ✓ in a checklist).
5. **Navigation by `#N`.** Slide N (1-based) shows for `location.hash === "#N"`, and the deck listens for `hashchange`; Flow's preview jumps to the slide being edited by setting the hash. The current slide has the `active` class; the others are `display: none`.
6. **Fit with a `resize` listener.** Scale the fixed 1280 × 720 stage by `Math.min(innerWidth / 1280, innerHeight / 720)` on load and on every `resize`.
7. **No inline event handlers** (`onclick="…"`, `onload="…"`). Attach listeners in the deck's `<script>` with `addEventListener`; inline handlers are blocked in the preview.
8. **Nothing visible outside the slides.** No keyboard-hint overlays or captions outside `#stage`; they show up in the outline as stray "Page text". A progress bar with no text is fine.

The library's `<style>` and `<script>` already meet rules 5–8; `deck.cjs new` copies them. Don't write a deck's CSS from scratch.

## Before you hand it over

- [ ] `node <skill folder>/scripts/deck.cjs check <deck>.html` prints `OK`: one `h1` per slide, no placeholders, no library text, no remote URLs or inline handlers, nothing outside the slides, page numbers in order, no two neighbouring slides on the same pattern.
- [ ] Each slide fits: open the deck in a browser at 1280 × 720 and look at every slide; nothing is clipped, overlaps another panel or the footer, or leaves half the slide empty. Then run this in the browser console (or a headless browser); it lists the titles of slides whose content overflows and must return `[]`:

  ```js
  (() => { const a = document.querySelector('.slide.active'), bad = []; document.querySelectorAll('.slide').forEach(s => { s.classList.add('active'); s.getAnimations({ subtree: true }).forEach(x => x.finish()); s.querySelectorAll('.body, .l, .in').forEach(b => { if (b.scrollHeight > b.clientHeight + 1 || b.scrollWidth > b.clientWidth + 1) bad.push(s.querySelector('h1').textContent); }); if (s !== a) s.classList.remove('active'); }); return bad; })()
  ```
- [ ] Reading only the `h1`s, top to bottom, tells the argument the user approved; every title is a claim with one `<em>` payoff.
- [ ] Every number, quote and name is in the outline file with its source, and the slide's footer cites it.
- [ ] The deck matches the approved outline: same slides, same order, same patterns, or the user agreed to each change.
- [ ] `#3` opens slide 3, arrow keys and clicks move between slides, `F` toggles full screen, and printing (`P`) gives one page per slide.

# Design system

The look every pattern shares, and how to keep a deck's text editable in the Flow outline. The library's `<style>` implements all of it; change tokens, not rules.

## Contents

- [Stage and frame](#stage-and-frame)
- [Tokens](#tokens): colours and rebranding
- [Type](#type)
- [Rhythm and depth](#rhythm-and-depth)
- [Screens](#screens): capture, frame, place, pin
- [Diagrams and charts](#diagrams-and-charts)
- [Keeping text editable](#keeping-text-editable)

## Stage and frame

**Stage.** A 1280 × 720 `#stage`, centred and scaled in `#viewport` on a dark backdrop. Slides pad 28px top and 44px sides; the footer is 32px high at the bottom. Set column widths in px or `fr` on `.split` and the pattern grids, never by absolute positioning (the title slide, pins, matrix items and the split image are the exceptions).

**Frame.** Every content slide has the 6px brand bar along the top (navy 70%, gold 30%), then kicker → `h1` → optional lede → `.body` (which takes the remaining height) → footer. `title-hero`, `title-plain` and `the-ask` use the full-bleed navy gradient instead; `statement` and `section-break` centre their text in `.in`.

## Tokens

All colours are `:root` variables. To rebrand, change the tokens only:

| Token | Role |
|---|---|
| `--navy`, `--navy-hi`, `--navy-lo` | Primary brand; title and ask gradients, numbers, table rules, the highlighted bar or outcome |
| `--blue` | Kicker, tags, the `<em>` payoff in titles |
| `--gold`, `--gold2`, `--gold-soft`, `--gold-wash` | The one highlight: pins, bar, highlighted card, current milestone, recommended option |
| `--sky`, `--teal`, `--teal-soft`, `--red`, `--red-soft`, `--green` | Chips, diagram fills, checks; never large areas |
| `--ink`, `--body`, `--mute` | Headings, body text, captions and footers |
| `--panel`, `--line` | Card fill and every hairline border |
| `--night`, `--backdrop` | Dark slide background, area around the stage |

A brand needs one dark primary, one bright accent for highlights and one mid accent for text emphasis. Keep `--ink` and `--body` at 4.5:1 contrast or better on white and on `--panel`, and `--mute` at 4.5:1 on white for footers. Propose one theme at gate 3; don't offer a menu of styles.

## Type

One system font stack (`--font`), one mono stack (`--mono`), no web fonts. Sizes at the 1280px stage:

| Use | Size |
|---|---|
| `title-hero` name | 96px, weight 700, tight tracking |
| `title-plain` title | 62px |
| `statement` title, `section-break` title, ask title | 44–50px |
| Slide `h1` | 28px, weight 700 |
| Big number | 160px, weight 800; section number 150px |
| KPI, fact and chart value numbers | 22–50px, weight 800 |
| Column, card and point `h3` | 15–21px |
| Lede, body, quotes | 13.5–18px; quote 26px |
| Card text, captions | 11.5–12.5px |
| Kicker, tags, table headers | 10–11px uppercase, letter-spacing .12–.16em |
| Footer | 10.5px; nothing smaller |

## Rhythm and depth

**Rhythm.** Alternate dense and open slides. One dark slide per six to eight, on the deck's showpiece or a part break. Slide content rises in with a short staggered animation (already in the style; `prefers-reduced-motion` and print turn it off). No other motion: no transitions between slides, no animated counters.

**Depth.** Screens sit in `.win` frames with a soft navy shadow; crops in `.crop`. Cards are flat with a hairline border. Shadows only on screens, timeline cards and floating tags.

## Screens

Real screens are what make these decks convincing. Prefer them over icons or stock art.

- **Capture** at 2× (for example a 1600 × 1000 window as 3200 × 2000 px) on demo data, never real customer or personal data. Save as `.webp` (or `.png`) in the deck's image folder. Make a `*-zoom` crop of each area you want to show large instead of scaling one screenshot.
- **Frame** full windows in `.win` with a `.tb` title bar whose `<span>` is the window title ("INC-2041 Payments latency — Beacon"); use `win dk` for dark-UI screens. Use `.crop` for a fragment without a title bar, and `split-image` for a photo.
- **Place** with `<img src="deck-name/file.webp" alt="what the screen shows">`. Images fill their box with `object-fit: cover` from the top left; aim a crop at a region with inline `style="object-position: 0 38%"`. Give `.shot` the class `ar` (and set its `aspect-ratio` to the image's) when pins must land exactly.
- **Pin** with `<span class="pin" style="left:46%;top:24%">1</span>` inside the `.shot` or `.crop`, in percent of the image; explain each number in a `.legend-list` or `.pin-key`. Gold numbers for a tour, navy letters (`pin n`) for parts of one item. At most six pins.
- **Alt text** on every content image says what the screen shows; decorative images (`.ghost`, timeline thumbnails) get `alt=""`.
- **No real screen?** Use a diagram, a chart, a big number or a table. Never ship a `.ph` placeholder, a broken image or a mock-up drawn in CSS.

## Diagrams and charts

**Diagrams** are inline `<svg class="diagram dg" viewBox="…" role="img" aria-label="…">`:

- Labels as `<text class="lbl">` and `<text class="sub">` (`.inv` on a dark box); boxes as `<rect class="box">` with `.gate` for the step or question that matters, `.ext` dashed for things outside scope and `.solid` for the outcome; arrows as `<path class="arr" marker-end="url(#ah)">`, return loops as `.loop`, rings as `.ring`; captions as `.cap`.
- Give each slide's arrow marker its own id (`ah`, `ah2`, …) so slides never share one.
- Don't add an `xmlns` URL; inline SVG doesn't need it. Inline SVG text stays editable in the outline; an SVG file in the image folder doesn't.

**Charts** are inline `<svg class="chart">` with a `viewBox`, so they scale with the slide:

- Compute every bar height and point position from the real numbers and keep the scale stated (a gridline value, or "Median minutes…" under the axis). Never invent data; with no figures, use a non-numeric pattern or ask.
- Label values directly on or above the bars (`.val`) and categories under them (`.cat`). Skip legends when direct labels work; at most two light gridlines (`.gl`) with their values (`.ax`).
- Neutral fill (`.bar`) for every series except the one that proves the claim (`.bar.hi`, `.dot.hi`). One series per chart.
- The `aria-label` lists the data, so the chart reads without seeing it.

## Keeping text editable

- One idea per element: a heading, a paragraph, a list item, a table cell, a card title. Use `h3` (or `h4` in timelines, swimlanes and roadmaps) for card and column titles, `p` for body text, `ul`/`li` for lists, `table` for tables, `blockquote` for quotes.
- Inline emphasis is fine (`<em>`, `<b>`, `<strong>`, `<code>`, `<a>`): each run becomes its own field. Don't split a word across elements (`<b>Bea</b>con`) or style single letters.
- Put the main class first (`class="card hi"`): the outline labels a field with its first class ("Paragraph · lede").
- No `&nbsp;`, `<br>` runs or empty elements for spacing; use CSS (`.in1` indents a line in a code panel). Write characters directly rather than entities, except `&amp;`, `&lt;` and `&gt;`.
- Keep text out of `<template>`, `<noscript>` and `<textarea>`; the outline skips them.
- Speaker notes go in `<aside class="notes">` inside their slide; they never show and stay editable.
- Set `<title>`; it appears as the Document field.
- Inline `style` attributes are fine for layout (grid placement, pin positions, object-position); outline edits never touch them.

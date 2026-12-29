# Acceptance checklists — frames and menus

> **How to prove a mockup frame or menu is actually done.**
> **Read when:** implementing a mockup, a visual uplift, a new menu, or any
> frame-based UI request.

**Sections:**
[The rule](#the-rule) ·
[Checklist format](#checklist-format) ·
[Commands](#commands) ·
[Capturing the screenshot](#capturing-the-screenshot) ·
[Visual evidence and distinctness](#visual-evidence-and-distinctness) ·
[Finish report](#finish-report) ·
[Verification and gate](#verification-and-gate)

## The rule

Treat every mockup frame and every menu as its own acceptance item. A promised
mockup HTML is never built without a spec and itemised checklist created
first. Before editing UI, run:

```bash
npm run mockup:new -- <name> --html <path-to-mockup.html>
```

It extracts every `<section data-screen="…">` frame and its visible chrome
elements and creates all three linked files inside the owning spec folder:

- `specs/<NNN>-<name>/spec.md` — status starts `Draft`; fill `Problem`,
  `Decisions`, `Behaviour`, `Design`, `Out of scope`, `Testing` and each
  frame's production mapping/design decisions. The mockup HTML is copied into
  this spec folder so the spec stays self-contained and tracked.
- `specs/<NNN>-<name>/<mockup>.html` — the tracked mockup copy named by the
  spec and checklist `Mockup:` metadata.
- `specs/<NNN>-<name>/acceptance/<name>.frames.json` — committed frame manifest with the
  frame ids, labels and extracted required elements.
- `specs/<NNN>-<name>/acceptance/<name>.md` — one row per frame/menu plus a
  `### <frame>` required-items checklist.

Every frame follows this chain:

> frame / menu → owning production surface → concrete change → test / check →
> fresh actual screenshot → completion status

A row may be marked `complete` only when **all** proofs exist:

1. its linked spec is no longer `Draft`;
2. every required item under its `### <frame>` section is checked `[x]` and
   describes a concrete visible element or behaviour from that mockup frame;
3. its `Owning production surface` names existing repo path(s) (in backticks);
4. its `Test / check` command is a real test command and passes when
   `npm run acceptance:verify -- <file>` runs it;
5. `Fresh screenshot` points to an existing, non-empty image of the real
   rendered production surface, captured after the final change and compared
   against that frame or menu. It is not a screenshot of the mockup and not a
   jsdom test.

`npm run acceptance:verify -- <file>` runs the checks and writes
`<name>.evidence.json` beside the checklist with the check result, required
items, concrete change, production-surface file hashes, screenshot SHA-256 and
timestamp. The gate lints that evidence; changing any surface file, required
item, change, check or screenshot after verification makes the evidence stale
until verify is run again. A passing unit test alone, a mockup screenshot, or
"the code looks right" never completes a row. Do not collapse several frames
or menus into one row; rows must match the manifest exactly.

## Checklist format

Store one Markdown file per feature in the owning spec's `acceptance/` folder
(`specs/<NNN>-<name>/acceptance/<name>.md`); every checklist there is linted.
Keep this table header and column order exactly:

```md
| Frame / menu | Owning production surface | Concrete change | Test / check | Fresh screenshot | Status |
| --- | --- | --- | --- | --- | --- |
| 12 Presentation | Presentation mode (`presentation.ts`) | Quiet top bar, progress, hints, rebuilt dock | `npm run test:playwright:smoke` | `specs/181-visual-uplift/acceptance/visual-uplift/12-presentation.png` | complete |
```

- **Status:** `todo`, `in-progress`, `blocked` or `complete`.
- **Owning production surface:** the existing repo path(s) that render this
  frame/menu (for example `src/webview/features/presentation.ts`), not the
  harness page. Their contents are hashed into the evidence.
- **Concrete change:** what visibly changed or is being proposed.
- **Test / check:** one focused command run from the repo root. Use
  `npm run <script>`, `npm test -- <path>`, `npx jest <path>`,
  `npx playwright test <path>` or `node <path>`. Do not put `npm run gate` in a
  row: the gate runs `lint:acceptance` itself.
- **Fresh screenshot:** a repo-relative PNG, JPG or WebP path that is committed
  with the change (not under `tmp/`, `test-output/`, `dist/` or `out/`).
- Cells must not contain a literal `|`; escape it as `\|` if unavoidable.

Checklist metadata must include `Spec:`, `Mockup:` and `Manifest:` lines. The
`Mockup:` value is a tracked path under `specs/`, `(manual)` when there is no
mockup, or `(not retained)` for a historic mockup lost before tracking; a
mockup path outside `specs/` or missing fails `lint:acceptance` and `lint:specs`.
`npm run mockup:new -- <name> --frames "Frame one, Menu: Table"` creates the
same linked files for a menu/feature without a mockup HTML. Keep generated
required items that match the frame and replace noisy ones with the concrete
elements that must be implemented and verified.

## Commands

```bash
npm run mockup:new -- visual-uplift --html <path-to-mockup.html>
npm run acceptance:verify -- specs/181-visual-uplift/acceptance/visual-uplift.md
npm run lint:acceptance
```

- `mockup:new` creates the spec, frame manifest and checklist with every
  frame/menu row set to `todo`; a checklist already using that name is refused.
- `acceptance:verify` validates every row and the spec/manifest coverage, runs
  each distinct complete-row check once, verifies screenshots and required
  items, and writes the sibling evidence file beside the checklist. It exits
  non-zero if any check fails or any field is missing.
- `lint:acceptance` is part of `lint:all` and `npm run gate`; it checks the
  table format, statuses, required items, manifest/spec coverage, runnable
  command targets and that each `complete` row still has matching evidence,
  current production-surface hashes and a matching screenshot hash.

## Capturing the screenshot

Capture the **actual rendered production surface**, not the mockup art and not
a jsdom snapshot:

- Browser harness page under `src/__tests__/playwright/harness/` (real webview
  bundle and compiled CSS) via Playwright, or
- a committed Playwright visual baseline under a `*-snapshots/` folder, or
- the real VS Code webview via `npm run test:e2e -- <spec>`.

Prefer a dedicated capture saved under the spec's `acceptance/` folder for each
frame or menu (for example `specs/181-visual-uplift/acceptance/visual-uplift/markdown-editor.png`),
then commit the image with the checklist and evidence. Capture
the frame's theme; take both light and dark when the frame claims both. Review
the image against the frame before marking the row complete: the concrete
change must be visible and no missing/unstyled pieces should remain.

## Visual evidence and distinctness

A user-facing UI spec needs a fresh screenshot **in context beside the UI it
could be confused with** (for example a review comment beside NOTE and WARNING
alerts) and a `Distinct from X by Y` line in `spec.md`, even when `Mockup` is
`(manual)`. The reviewer must open and view the image; a fresh hash proves only
that the file changed, not that the visual judgment is right. Place tracked
evidence under the owning `specs/<NNN>-<name>/evidence/` folder; the monitor
copy is untracked scratch. For specs created after 2026-12-29 `lint:specs`
requires a `**Visual evidence**:` line naming an existing tracked image under
`specs/` (or `none (no UI, why)` for a non-UI change) and a distinct-from line.

## Finish report

Lead the completion report with: journey evidence through the real entry
surface, which screenshots you viewed, the shipped default state, and
residuals/blockers first. Then give test counts, commit SHAs and base SHA.
"Gate green" alone is never "done".

## Verification and gate

1. Create the linked spec, manifest and checklist with `mockup:new` before
   editing UI. Keep rows `todo` / `in-progress` while working; set the spec to
   `In progress` once implementation starts.
2. Fill each frame's `### <frame>` required items with concrete production
   elements from the mockup, implement the owning surface and focused test.
3. Capture a fresh rendered screenshot after the final UI change, mark the row
   `complete`, and check every required item `[x]`.
4. Run `npm run acceptance:verify -- <file>` so the checks pass and the
   evidence file records the screenshot, required-item and surface hashes.
5. Run `npm run lint:acceptance` (or `npm run gate`). If a production surface,
   check, screenshot, change, required item or row changes later, re-run
   `acceptance:verify`; stale hashes and missing evidence fail the gate.

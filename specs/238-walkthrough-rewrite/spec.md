# Feature Specification: walkthrough-rewrite

**Mockup**: `(manual)`
**Spec**: `238-walkthrough-rewrite`
**Created**: 2026-12-29
**Status**: Implemented (2026-12-28)
**Workflow**: mockup-frames

## Sections

- Problem
- Frame requirements
- Decisions
- Behaviour
- Design
- Out of scope
- Testing
- Files

## Understanding

- **Owner paraphrase** (Kamran, 2026-12-28 20:32 EST): rewrite and improve the four `media/walkthrough/*.md` files, which are part of the app through `contributes.walkthroughs`, verify every UI label and claim against current source, align `package.nls.json`, and screenshot all four steps in the VS Code Get Started walkthrough UI.
- **Scope**: plain-English, product-owner-first copy for the four steps; exact menu, sidebar, slash-menu, settings and AI labels from current `develop` (including Flow Home v0 and the AI Beta page); neutral examples only; keep file paths and completion events unchanged; align step titles/descriptions in `package.nls.json`.
- **Exclusions**: no new walkthrough steps, no feature-flag change for Flow Home, no Share card mention in the graph step (it would overload one job per step), no publish.

## Problem

The four Get Started step markdown files were terse feature notes with older labels ("Link health", "Local IDE agent" as prose, "Turn on AI") and a claim that every AI change is reviewed before it lands. They did not match the current Flow Home Workspace tab labels, slash-menu catalogue, Settings → AI (Beta) options, or the actual behaviour of Ask AI refinements versus agent edit review.

## Frame requirements

### Open a note in Flow

Mockup frame: `open-a-note-in-flow`

- Working files `media/walkthrough/openFile.md` body renders under step title "Open a note in Flow".
- Body covers `.md`/`.markdown` opening formatted, the **Flow → Open in text editor** path, and Word/PowerPoint/Excel/PDF open support.
- Neutral example text only; file stays plain Markdown on disk.

Production mapping: rendered by VS Code Walkthrough from `media/walkthrough/openFile.md`; title/description from `package.nls.json`.

### Write with the toolbar and slash menu

Mockup frame: `write-with-the-toolbar-and-slash-menu`

- Working files `media/walkthrough/toolbar.md` body renders under step title "Write with the toolbar and slash menu".
- Body lists slash-menu inserts truthfully, including spreadsheets, task lists, tables of contents and diagrams; AI actions appear once AI is on.
- Neutral example text only.

Production mapping: rendered by VS Code Walkthrough from `media/walkthrough/toolbar.md`; title/description from `package.nls.json`.

### See how your notes connect

Mockup frame: `see-how-your-notes-connect`

- Working files `media/walkthrough/graph.md` body renders under step title "See how your notes connect".
- Body uses current paths/labels: **Flow → Open knowledge graph**, Flow Home **Workspace** tab **Workspace health → Open full graph**, **Needs attention**, **Fix**/**Choose**, **Rebuild index**/**Rebuild**, and notes Flow Home must be turned on.
- Neutral example text only.

Production mapping: rendered by VS Code Walkthrough from `media/walkthrough/graph.md`; title/description from `package.nls.json`.

### Turn on AI your way

Mockup frame: `turn-on-ai-your-way`

- Working files `media/walkthrough/ai.md` body renders under step title "Turn on AI, your way".
- Body uses **Settings → AI (Beta)**, **Local IDE agent** and **Ollama-compatible endpoint**, and states AI is off until a connection is chosen.
- Body states review truthfully: Ask AI replaces the selection in place and can be undone; agent edits are marked for **Keep** or **Revert**.
- Neutral example text only.

Production mapping: rendered by VS Code Walkthrough from `media/walkthrough/ai.md`; title/description from `package.nls.json`.

## Decisions

- Verified labels against current source: editor title menu **Flow → Open in text editor** / **Open knowledge graph**; slash catalogue labels from `src/shared/editorCommandMeta.ts`; Flow Home Workspace tab **Needs attention** and **Workspace health** (`WorkspaceTab.tsx`, `AttentionGroup.tsx`<!-- lint-docs-ignore -->); Settings page label **AI (Beta)** (`src/webview/settings/pages/aiPage.ts`); connection labels **Local IDE agent** / **Ollama-compatible endpoint** (`src/shared/aiConnection.ts`); agent review **Keep**/**Revert** (`agentReviewBar.ts`).
- Flow Home is off by default (`flow.home.enabled` default false), so the graph step gives the always-available editor-title path and qualifies the Flow Home Workspace paths with "if Flow Home is turned on".
- The Share card/status strip from Flow Home v0 is not mentioned in the graph step: one job per step, no overload.
- The old "You review every change before it lands" claim is corrected: Ask AI rewrite applies in place and is undoable; agent edits use the Keep/Revert review bar.
- Step file names and completion events stay unchanged so `contributes.walkthroughs` references and completion behaviour remain valid.
- `package.nls.json` step titles and descriptions align with the rewritten Markdown; command links keep pointing at contributed commands.

## Behaviour

| Trigger | Result |
| --- | --- |
| Get Started / Flow: Open Get started | Walkthrough opens with four steps matching the rewritten titles. |
| Step selected | Step title, description and rewritten Markdown body render in VS Code. |
| Action link clicked | Existing commands still open a note, knowledge graph and AI settings. |

## Design

Plain Markdown walkthrough bodies rendered by VS Code's Walkthrough UI; no mockup HTML and no production UI styling change. Neutral examples only.

## Out of scope

- New steps or changes to `contributes.walkthroughs` completion events.
- Enabling Flow Home by default or changing its feature flag.
- Share card/status strip mention in the walkthrough.
- Any publish or changelog change (handled in the linked brief 3/4 decision packet).

## Testing

- Jest: `src/__tests__/architecture/walkthrough.test.ts`, `src/__tests__/architecture/walkthroughCompletion.test.ts`, `src/__tests__/architecture/flowHomeContributions.test.ts`, `src/__tests__/architecture/copyGuards.test.ts`.
- VS Code E2E: `src/__tests__/e2e/42-get-started-walkthrough.spec.ts` (renders all four steps and captures acceptance screenshots when asked).
- Fresh rendered screenshots under `specs/238-walkthrough-rewrite/acceptance/walkthrough-rewrite/` verified with `npm run acceptance:verify -- specs/238-walkthrough-rewrite/acceptance/walkthrough-rewrite.md`.
- Full `npm run gate` through the FIFO queue, merge/push via `npm run feature:finish`.

## Files

| File | Role |
| --- | --- |
| `media/walkthrough/openFile.md`, `toolbar.md`, `graph.md`, `ai.md` | Rewritten walkthrough step bodies |
| `package.nls.json` | Aligned walkthrough step titles and descriptions |
| `src/__tests__/architecture/walkthrough.test.ts` | Step H1/body contract test |
| `src/__tests__/e2e/42-get-started-walkthrough.spec.ts` | Real VS Code walkthrough render test and screenshot capture |
| `specs/238-walkthrough-rewrite/*` | Spec, acceptance checklist, screenshots and evidence |

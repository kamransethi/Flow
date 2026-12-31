# Frame acceptance — walkthrough-rewrite

Spec: specs/238-walkthrough-rewrite/spec.md
Mockup: (manual)
Manifest: specs/238-walkthrough-rewrite/acceptance/walkthrough-rewrite.frames.json
Created: 2026-12-29

| Frame / menu                          | Owning production surface                                                          | Concrete change                                                                                                                              | Test / check                                     | Fresh screenshot                                                                                         | Status   |
| ------------------------------------- | ---------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ | -------------------------------------------------------------------------------------------------------- | -------- |
| Open a note in Flow                   | `src/features/home/flowHome.ts` `media/walkthrough/openFile.md` `package.nls.json` | Rewritten open-a-note step: plain Markdown, Flow → Open in text editor, Word/PowerPoint/Excel/PDF viewers                                    | `npm run test:e2e -- 42-get-started-walkthrough` | `specs/238-walkthrough-rewrite/acceptance/walkthrough-rewrite/open-a-note-in-flow.png`                   | complete |
| Write with the toolbar and slash menu | `src/features/home/flowHome.ts` `media/walkthrough/toolbar.md` `package.nls.json`  | Rewritten toolbar/slash step: spreadsheets, task lists, tables of contents, diagrams, AI actions when AI is on                               | `npm run test:e2e -- 42-get-started-walkthrough` | `specs/238-walkthrough-rewrite/acceptance/walkthrough-rewrite/write-with-the-toolbar-and-slash-menu.png` | complete |
| See how your notes connect            | `src/features/home/flowHome.ts` `media/walkthrough/graph.md` `package.nls.json`    | Rewritten graph step: Flow → Open knowledge graph, Flow Home This note/Inbox, Rebuild index                                                  | `npm run test:e2e -- 42-get-started-walkthrough` | `specs/238-walkthrough-rewrite/acceptance/walkthrough-rewrite/see-how-your-notes-connect.png`            | complete |
| Turn on AI your way                   | `src/features/home/flowHome.ts` `media/walkthrough/ai.md` `package.nls.json`       | Rewritten AI step: Settings → AI (Beta), Local IDE agent / Ollama-compatible endpoint, off by default, Ask AI in place vs Keep/Revert review | `npm run test:e2e -- 42-get-started-walkthrough` | `specs/238-walkthrough-rewrite/acceptance/walkthrough-rewrite/turn-on-ai-your-way.png`                   | complete |

## Required items

### Open a note in Flow

- [x] VS Code Walkthrough shows step title "Open a note in Flow".
- [x] Body shows "Click any `.md` or `.markdown` file in the Explorer", plain Markdown on disk, **Flow → Open in text editor**, and Word/PowerPoint/Excel/PDF support.
- [x] No old wording ("Open a Markdown file in Flow") remains visible.

### Write with the toolbar and slash menu

- [x] VS Code Walkthrough shows step title "Write with the toolbar and slash menu".
- [x] Body names tables, spreadsheets, task lists, tables of contents and Mermaid/drawing/BPMN/DMN/form diagrams.
- [x] Selection bar AI actions are qualified with "once AI is on".
- [x] No duplicated "callouts" bullet from the old draft remains.

### See how your notes connect

- [x] VS Code Walkthrough shows step title "See how your notes connect".
- [x] Body names **Flow → Open knowledge graph**, **Open full graph**, **Inbox**, **Rebuild index** and "if Flow Home is turned on".
- [x] No old "Link health" wording remains.

### Turn on AI your way

- [x] VS Code Walkthrough shows step title "Turn on AI, your way".
- [x] Body names **Settings → AI (Beta)**, **Local IDE agent** and **Ollama-compatible endpoint**, and states AI is off until a connection is chosen.
- [x] Body states Ask AI replaces the selected text in place and can be undone, while agent edits offer **Keep** or **Revert**.
- [x] No "You review every change before it lands" claim remains.

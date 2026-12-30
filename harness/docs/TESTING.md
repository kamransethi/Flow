# Testing — Flow

> **How you prove a change works.**
> **Read when:** writing any test, choosing a test layer, or about to say a
> change is done.

**Sections:**
[Core principle](#core-principle-automated-verification-not-self-doubt) ·
[The three layers](#the-three-layers) ·
[Which layer verifies your change?](#which-layer-verifies-your-change) ·
[Layer 1 — Jest unit tests](#layer-1--jest-unit-tests) ·
[Layer 2 — Playwright browser harness](#layer-2--playwright-browser-harness) ·
[Layer 3 — VS Code E2E](#layer-3--vs-code-e2e) (gotchas: `ELECTRON_RUN_AS_NODE`, worktrees, modifier keys, nested iframe) ·
[The Testing Contract](#the-testing-contract) ·
[Validation feedback loop](#validation-feedback-loop) ·
[Test quality rules](#test-quality-rules) ·
[Verification gates](#verification-gates--run-before-saying-done) ·
["Am I allowed to ask the user to test this?"](#am-i-allowed-to-ask-the-user-to-test-this)

Three layers of automated testing. Between them, almost everything this
extension does can be verified without a human clicking through the UI. If
you're about to write "please test this manually," first prove none of the three
layers can cover it — that is rare.

## Core principle: automated verification, not self-doubt

1. **Every change ships with a test that proves it works** — not that it
   compiles, but one that would **fail if the behaviour regressed**.
2. **Pick the lowest layer that can actually exercise the behaviour.** Lower
   layers are faster and more precise.
3. **Never ask the user to manually test as a substitute for writing a test.**
   Manual verification is a last resort for the genuinely non-automatable (does
   this AI prose read well?), and even then you state what you already verified
   automatically and precisely what is left for a human.
4. **If you are unsure whether your change works, that is a missing test, not a**
   **question for the user.** Write the test that removes your doubt.
5. **Walk the user's journey, not only your function.** Exercise the entry
   surface (real slash dispatcher, menu, dialog) from the shipped default state
   and first-run empty state, with UI it could be confused with.

## The three layers

| Layer                  | Runner                 | What runs                                                                            | Sees VS Code? | Sees real webview?     | Speed       | Command                   |
| ---------------------- | ---------------------- | ------------------------------------------------------------------------------------ | ------------- | ---------------------- | ----------- | ------------------------- |
| 1. **Unit**            | Jest + ts-jest + jsdom | Pure functions, handlers, a real TipTap `Editor` in jsdom                            | No (mocked)   | No (jsdom)             | ms          | `npm test`                |
| 2. **Browser harness** | Playwright + Chrome    | The **real compiled webview bundle** in a static page, driven via `window.editorAPI` | No            | Yes, no extension host | seconds     | `npm run test:playwright` |
| 3. **VS Code E2E**     | Playwright `_electron` | The **real extension** in a real VS Code window                                      | Yes (real)    | Yes (real iframe)      | 10–40s/test | `npm run test:e2e`        |

## Which layer verifies your change?

```mermaid
flowchart TB
    start{"What did you change?"} --> q1{"Is it pure logic?<br/>serializer, parser, path,<br/>escaping, graph query, handler"}
    q1 -->|yes| unit["**Layer 1 — Unit**<br/>import it and assert<br/>buildTestContext for handlers<br/>in-memory GraphDatabase for flow"]

    q1 -->|no| q2{"Markdown ⇄ ProseMirror<br/>round trip for a node/mark?"}
    q2 -->|yes| both["**Layer 1** real Editor in jsdom<br/>then **Layer 2** for<br/>full-bundle confidence"]

    q2 -->|no| q3{"Does it need the<br/>extension host?<br/>postMessage, save, activation,<br/>OS clipboard, VS Code menus"}
    q3 -->|yes| e2e["**Layer 3 — VS Code E2E**<br/>the layer that replaces<br/>'please test it manually'"]

    q3 -->|no| q4{"Needs a real browser<br/>and the real bundle?<br/>panel rendering, layout, CSS"}
    q4 -->|yes| harness["**Layer 2 — Browser harness**<br/>tag @visual for<br/>screenshot diffing"]
    q4 -->|no| unit

    classDef pick fill:#e8f4fe,stroke:#155DFF
    class unit,both,e2e,harness pick
```

Start at the lowest layer that can reach the behaviour; climb only when it
genuinely can't.

## Layer 1 — Jest unit tests

Config `jest.config.js`. Location `src/**/__tests__/**/*.test.ts` or any
`*.test.ts`.

```bash
npm test                           # all
npm test -- path/to/file.test.ts   # one file
npm run test:watch
npm run test:coverage              # coverage threshold (not in precommit)
```

Default `testEnvironment` is **jsdom**. For pure Node tests, opt out per file
with the first-line pragma `/** @jest-environment node */`.

Jest caps workers from the machine's RAM (one per 5 GB, and at most CPUs − 1,
so a 24 GB machine runs 4 workers instead of 11) and recycles a worker after
1 GB of idle heap. Set `FLOW_JEST_WORKERS=<n>` to override the cap. `lint:all`
runs at most 4 checks at once and ESLint uses 2 workers to keep the peak low.

**Mocks are automatic** — `moduleNameMapper` already swaps `vscode` →
`src/__mocks__/vscode.ts`, plus mocks for `mermaid`, `uuid`,
`emoji-picker-element`, CSS/LESS/SCSS imports, `@ironcalc/workbook` and
`@tiptap/suggestion`; `marked` maps to its real UMD build and `cheerio`
to its CommonJS build. Do **not** mock these yourself. Path
aliases (`@shared/`, `@core/`, `@editor/`, `@features/`, `@webview/`)
resolve as in `tsconfig.json`.

**Gotcha: sql.js under Jest/jsdom.** `jest-environment-jsdom` resolves the
`browser` export condition, and sql.js's `exports` map then picks a browser
build that fails under jsdom. Import the Node build by explicit subpath
(`sql.js/dist/sql-wasm.js`, as `core/graph/sqlEngine.ts` does), never the
bare `"sql.js"` specifier. jsdom also lacks `TextEncoder`/`TextDecoder`, which
sql.js needs; `src/__tests__/setup.ts` polyfills them from `util`, so don't
remove that polyfill.

**Handler tests — use the shared fixture.** Never hand-roll a `HandlerContext`:

```ts
import { buildTestContext, makeRouter } from "../../helpers/testProviderContext";

const ctx = buildTestContext();            // captures postMessage into ctx.sent
await handleMyThing({ type: MessageType.MY_THING, ... }, ctx);
expect(ctx.sent).toEqual([{ type: MessageType.MY_THING_RESULT, ... }]);

const router = makeRouter();               // registration test
registerMyHandlers(router as never);
expect(router.handlers.has(MessageType.MY_THING)).toBe(true);
```

Override per test via `buildTestContext({ document, getConfig })`.

**TipTap round-trip tests — a real Editor in jsdom.** This is the primary way to
test serializers and node/mark behaviour without a browser. Mirror the
production extension list; canonical example
`src/__tests__/extensions/tables/tableCellHeadings.test.ts`.

```ts
/** @jest-environment jsdom */
const editor = new Editor({ element, extensions: [/* prod-identical */] });
editor.commands.setContent(md, { contentType: "markdown" } as any); // md → PM
const out = (editor as any).getMarkdown(); // PM → md
```

To assert structure rather than text, walk `editor.state.doc.descendants(...)`.

**Coverage** floor: `coverageThreshold` in `jest.config.js` (static 20% global).
Checked only by `npm run test:coverage` and the pre-push hook on `main` /
`release*` (`npx jest --coverage`); `npm run precommit` runs `jest` without
`--coverage`. "Only moves up" is a convention: raise the threshold by hand,
nothing enforces it. Untested VS Code-dependent or UI-heavy code can still fail
the pre-push floor — unit-test the testable parts, or cover them at Layer 2/3.

## Layer 2 — Playwright browser harness

Config `playwright.config.ts`. Location `src/__tests__/playwright/*.spec.ts`.
Harness sources `src/__tests__/playwright/harness/`.

```bash
npm run test:playwright          # all harness specs (builds harness first)
npm run test:playwright:smoke    # only @smoke
npm run test:visual              # only @visual (screenshot diffs)
npm run test:visual:update       # re-baseline
npm run test:roundtrip           # only @roundtrip
npm run test:playwright:ui       # interactive
```

Always go through these scripts: a bare `npx playwright test` skips
`build:playwright-harness` and runs against a stale harness, and visual specs
read the built CSS in `dist/`, so run `npm run build:debug` first or the diffs
are misleading.

**Component gallery.** `src/__tests__/playwright/harness/gallery.html` (`gallery-harness.tsx`) renders every
shared UI component, the `uiDom*` builders and `DialogSystem` dialogs on one page in
Flow light and dark (`/gallery?theme=light|dark`; use the clean URL, `serve` drops the
query on `/gallery.html`). Modal dialogs and floating surfaces are drawn in flow so a
full-page screenshot captures them. `component-gallery.visual.spec.ts` snapshots both
themes; run `npm run test:visual`, and re-baseline with `npm run test:visual:update`
after an intended UI change. Add a new shared component to the gallery in the same change.

**Frame and menu acceptance.** Every promised mockup HTML gets a spec
(`specs/<NNN>-<name>/spec.md`), frame manifest and itemised checklist in the
spec's `acceptance/` folder via `npm run mockup:new -- <name> --html <path>`
before UI work. A row is `complete` only with a non-Draft spec, every required item
checked, a passing check command, a fresh actual rendered screenshot and
unchanged production-surface hashes, recorded by
`npm run acceptance:verify -- <file>` and enforced by
`npm run lint:acceptance`; see
[Frame and menu acceptance](ACCEPTANCE.md#the-rule).

**Visual baselines.** Screenshots are committed per platform
(`*-chromium-<platform>.png` in `<spec>-snapshots/`); macOS and Windows sets
are tracked. Font rendering differs per OS, so `hasBaselines`
(`src/__tests__/playwright/visualBaselines.ts`) matches the running platform.
On a platform with no baseline set (Linux) the screenshot tests skip with
`NO_BASELINES_REASON`; the gallery's console-error check still runs. To
re-baseline after an intended UI change, run on the target OS:

```bash
npm run test:visual:update
```

(which runs `build:webview:debug`, `build:playwright-harness` and
`--update-snapshots` for every `@visual` spec). Review the changed PNGs before
committing them; never commit baselines from another OS under this platform's
name.

`npm run build:playwright-harness` compiles the **real webview bundle** into
static harness pages, `npx serve` hosts them on `http://localhost:4321`, and
Playwright drives real Chromium against them.

**It has the real bundle but no VS Code** — no `acquireVsCodeApi`, no message
host, no extension-side feature registration (no context menu, no
keyboard-shortcut feature, no save pipeline). The harness exposes a scripting
bridge on `window` instead:

```ts
await page.waitForFunction(() => (window as any).editorAPI?.isReady());
await page.evaluate((md) => (window as any).editorAPI.setMarkdown(md), md);
const out = await page.evaluate(() => (window as any).editorAPI.getMarkdown());
```

Canonical example `src/__tests__/playwright/link-serialization.spec.ts`.

**Two harness pages, different editors.** `index.html` (`src/__tests__/playwright/harness/editor-harness.ts`)
is a cut-down TipTap setup: no highlight, panels, alerts, wikilinks, comments,
mermaid or toc. To test what the production editor does on load and save, use
`syntax-roundtrip.html` (`src/__tests__/playwright/harness/syntax-roundtrip-harness.ts`). It runs
`buildEditorExtensions`, the frontmatter split and restore, and
`getEditorMarkdownForSync`, with HTML comment preservation on. Canonical example
`src/__tests__/playwright/syntax-registry-roundtrip.spec.ts`.

**Gotcha: optional TipTap peers.** A harness entry that bundles the production
extension list must shim `@tiptap/extension-collaboration`, `y-tiptap` and
`extension-node-range` (see `scripts/build-playwright-harness.js`, matching
`build-webview.js`). Without the shim, DragHandle's dynamic `require` throws and
`editorAPI.isReady()` never becomes true, so every test times out in
`waitForEditor` with no other error.

**Gotcha: the harness strips CSS imports.** `build-playwright-harness.js` maps
`.css` to esbuild's `empty` loader, so a module's `import "./x.css"` ships no
styles. A spec that depends on layout, visibility or z-index must inject the
files itself with `page.addStyleTag({ path })` — e.g.
`icon-picker.spec.ts` injects `shared/tokens.css`, `core/iconSets.css` and
`utils/iconPicker.css`. Otherwise the element exists but has no size or
position, and visibility/click assertions fail.

**Gotcha: icon assets must exist.** Icon specs fetch `index.json` and
`<set>.json` from the generated `icons/` folder beside the harness pages (pages set
`window.flowIconAssetsBaseUri = "icons"`). They are generated by
`npm run build:playwright-harness` (run by `npm run test:playwright`); running
`npx playwright test` directly against a stale harness gives missing-icon
glyphs and an empty picker. In the VS Code layer the same files come from
`dist/icons/`, generated by `scripts/build-webview.js`.

**Gotcha: `npx playwright test <spec>` does not rebuild the harness.** After a
webview source change, a spec run directly tests the _previous_ bundle — and
in a fresh worktree (no harness built yet) every test fails in `beforeEach`
with `page.waitForFunction: Timeout 10000ms exceeded` waiting for
`editorAPI.isReady()`, which looks like a broken page. Run
`npm run build:playwright-harness` first, or use the `test:playwright*` npm
scripts, which do it for you.

**Gotcha: in a fresh checkout or worktree, build the webview once first.**
`build:playwright-harness` imports CSS that only `scripts/build-webview.js`
generates (`settingsPanel.generated.css`). Without it the harness build fails
with `Could not resolve "./settingsPanel.generated.css"`, and any spec you run
next hangs or times out against no harness. Run `npm run build:debug` once.

**Tags** (put them in the test title): `@smoke` fast must-pass sanity, run
by `scripts/release.mjs` and the `main`/`release` pre-push hook · `@visual` screenshot regression, needs committed
baselines · `@roundtrip` markdown fidelity through the real bundle, run by
`build:release`.

| Good for                                           | Not for                                    |
| -------------------------------------------------- | ------------------------------------------ |
| Serialization round-trips through the real bundle  | Anything needing the extension host        |
| Panel rendering (graph/Excalidraw/IronCalc)        | Real OS clipboard round-trips              |
| Visual regression                                  | Custom-editor activation / file open flows |
| Webview DOM logic reachable via `window.*` bridges | — those belong in Layer 3                  |

## Layer 3 — VS Code E2E

Config `playwright.e2e.config.ts`. Location `src/__tests__/e2e/*.spec.ts`.
Helpers `src/__tests__/e2e/helpers/launch.ts`, `helpers/record.ts`.

Launches **the actual extension inside a real VS Code window** via Playwright's
`_electron` API (`--extensionDevelopmentPath=<repo>`): real webview iframe, real
context menus, real clipboard, real `postMessage`, real save-to-disk. **This is**
**what replaces manual testing for UI wiring.**

```bash
npm run test:e2e                                        # all
npm run test:e2e:smoke                                  # @smoke gate subset
npm run test:e2e -- src/__tests__/e2e/21-foo.spec.ts    # one spec
npm run test:e2e:record                                 # video + screenshots
```

### Gotcha: `ELECTRON_RUN_AS_NODE`

If the environment has `ELECTRON_RUN_AS_NODE=1` (common in agent/dev shells),
VS Code's binary runs as **plain Node** instead of launching the app, and every
launch fails with `Process failed to launch!`. `src/__tests__/e2e/helpers/launch.ts`
removes `ELECTRON_RUN_AS_NODE` from the child environment, so `npm run test:e2e`
works in that shell on Windows and macOS without a POSIX `VAR=` prefix.

### Gotcha: Linux GPU — hardware EGL when a render node exists, SwiftShader otherwise

Headless Linux runs under Xvfb, which is a software framebuffer: without
GPU flags WebGL is off and the OpenFlowKit canvas shows its fallback.
`helpers/launch.ts` (spec 255) picks ANGLE's EGL backend
(`--use-gl=angle --use-angle=gl-egl --ignore-gpu-blocklist`) when a DRM
render node (`/dev/dri/renderD*`) is readable/writable by the test
process — on APPSERV that is the Intel UHD 630 (i915/Mesa), verified
2026-12-29 by the WebGL renderer string
`ANGLE (Intel, Mesa Intel(R) UHD Graphics 630 (CFL GT2), OpenGL ES 3.2)`
with canvas output identical to SwiftShader at ~2.4x less CPU. With no
accessible render node it falls back to SwiftShader
(`--use-angle=swiftshader --enable-unsafe-swiftshader`, spec 254) so the
canvas still renders. `FLOW_E2E_GPU=hardware|swiftshader|off` overrides;
record the renderer string with golden screenshots, since hardware,
SwiftShader and Mac Metal rasterise slightly differently. The test
process needs render-node access (root lane on APPSERV; a non-root lane
needs the `render` group).

### Gotcha: VS Code path and platform shortcuts

`launchVSCode` finds VS Code per platform (macOS app bundle, Windows
`%LOCALAPPDATA%\Programs\Microsoft VS Code\Code.exe` / Program Files, Linux
`code`); set `FLOW_VSCODE_PATH` for a custom install. Specs use the exported
`MOD` (`Meta` on macOS, `Control` elsewhere) or Playwright's `ControlOrMeta`
for shortcut chords, never a bare `Meta+...`, so they run on Windows too.

### Gotcha: git worktrees don't get their own `node_modules`

A worktree created under `.opencode/worktrees/` has no local `node_modules` —
`npm`/`npx`-invoked tools (`jest`, `eslint`, `tsc`) still work because Node's
module resolution walks up to the main checkout's `node_modules`, but scripts
that shell out with a literal relative path (e.g. `build-webview.js` calling
`node_modules/.bin/tailwindcss`) fail with `ENOENT`/"command not found" since
that path doesn't exist under the worktree root. Jest suites that import a
package whose `moduleNameMapper` entry was generated with an absolute,
worktree-specific path (e.g. `cheerio/slim`) also fail to resolve. Treat these
as environment artifacts, not regressions, when they affect files you didn't
touch — `npm install` inside the worktree is the real fix, not a code change.

Fresh-worktree bootstrap: `npm ci --ignore-scripts`. If `prepare` (git-hook
install, `harness/bin/install-git-hooks.js`) makes an otherwise successful install
report failure in a worktree, `--ignore-scripts` skips it; run
`node harness/bin/install-git-hooks.js` afterwards if you need the hooks there. When a change touches
`package.json`, test against a real `npm ci`, not a symlinked `node_modules`
from the main checkout — the shared tree still holds packages you removed and
hides a missing declaration.

### Gotcha: default settings can hide layout bugs

`flow.showSelectionToolbar` is off by default, and when it's off
the floating selection bar is removed from the DOM as soon as settings load. A
layout bug caused by that bar (e.g. the TOC pane tabs sliding under the toolbar
at the bottom of the page) passes E2E with default settings. Pass the setting
via `launchVSCode(fixture, { ... })` to reproduce it.

### Gotcha: the launch helper hides workbench toasts and the Chat side bar

Toasts (e.g. "All installed extensions are temporarily disabled") intercept
clicks bottom-right, and the default-open Chat side bar squeezes the editor, so
`helpers/launch.ts` hides both. Window size still varies by machine, so don't
assert layout that only holds above a certain width.

### Gotcha: workbench shortcuts can be swallowed by the editor webview

When focus is inside the Flow editor, a workbench keybinding such as
`Meta+Shift+M` (Problems) is delivered to the webview and intermittently does
nothing. To open workbench UI, click it (e.g. the status-bar `status.problems`
item), retried with `expect(...).toPass()`, rather than pressing a shortcut.

### Platform gotcha: modifier keys

E2E runs on the host OS. Use the exported `MOD` helper (or `ControlOrMeta`) for
shortcut chords: on **macOS** select-all is `Meta+a`, not `Control+a`; on
Windows it is `Control+a`. A hardcoded wrong modifier silently does nothing —
you'll see menu items correctly render _disabled_ because no selection was made.
That's a test bug, not a product bug.

### The webview lives in a nested iframe

`iframe.webview.ready` → inner iframe. Use the helpers; never hand-roll frame
lookup:

```ts
import { launchVSCode, waitForEditor } from "./helpers/launch";

const session = await launchVSCode(); // opens sample.md fixture
try {
  const frame = await waitForEditor(session.window); // Frame with .ProseMirror
  const editor = frame.locator(".tiptap.ProseMirror");
  await expect(editor).toBeVisible({ timeout: 30000 });
  // ... drive the UI ...
} finally {
  await session.teardown("my-test"); // closes VS Code, cleans temp workspace
}
```

`launchVSCode(fixtureName?)` copies `src/__tests__/e2e/fixtures/` into a
throwaway workspace, writes a settings.json associating `.md` with the Flow
editor, and dismisses onboarding modals. Add new fixtures to that folder.

### Driving real UI

- **Context menu:** `await editor.click({ button: "right" })`, then
  `frame.getByText("Copy as markdown", { exact: true })`. Menu DOM lives in the
  webview frame.
- **Disabled menu items:** items guarded by an `enabledFn` render disabled. A
  click timing out with "element is not enabled" usually means you didn't
  establish the precondition (e.g. a real selection) — fix the test, then trust
  the guard.
- **Clipboard:** read from inside the frame,
  `await frame.evaluate(() => navigator.clipboard.readText())`. **Seed** it from
  Electron's main process,
  `session.app.evaluate(({ clipboard }, t) => clipboard.writeText(t), text)`:
  `writeText` inside the webview throws `NotAllowedError: Document is not
focused` whenever another window is in front.
- **Assert on rendered nodes, not raw text**, to prove parsing happened:
  `expect(editor.locator("h1", { hasText: "Injected Heading" })).toBeVisible()`.
- **Reading saved markdown:** press save, then read the file from
  `session.workspaceDir` with `fs`.

Canonical example `src/__tests__/e2e/21-copy-paste-markdown.spec.ts`.

Each test relaunches VS Code (\~8–40s). Keep E2E specs focused on wiring lower
layers cannot reach; don't re-test pure logic here. One or two assertions per
behaviour is enough — the point is "the real thing is wired up correctly."

The e2e HTML reporter prints a "reporter output folder clashes with the tests
output folder" warning. Pre-existing config noise; it does not affect pass/fail.

## The Testing Contract

A change without its required test is **not done**. Machine-checked: only the
handler row, partly — `lint:arch` `handler-test-coverage` requires a same-named
test file per handler (not `buildTestContext` use). `lint:message-contracts`
checks a handler exists, not a test. `npm run precommit` runs the existing
suites (contract tests, `lint:docs`, refactor row) but can't tell whether the
new test a row requires was written: that is review-only.

| Change type                                             | Required test                                                                                                                                                                        | Location                                                                        |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------- |
| New message type                                        | Handler unit test **+** webview sender test                                                                                                                                          | `src/__tests__/`                                                                |
| New message handler                                     | Unit test via `buildTestContext`                                                                                                                                                     | `src/__tests__/editor/` or `.../features/`                                      |
| New TipTap node/mark                                    | Round-trip: markdown → ProseMirror → markdown                                                                                                                                        | `src/__tests__/extensions/`                                                     |
| New flow capability                                     | Unit test against in-memory `GraphDatabase`                                                                                                                                          | `src/__tests__/features/flow/`                                                  |
| New utility function                                    | Unit test: happy path **+** edge cases                                                                                                                                               | nearest `__tests__/`                                                            |
| Bug fix                                                 | Regression test that **fails before the fix**, commented with the bug                                                                                                                | nearest `__tests__/`                                                            |
| Panel / visual change                                   | Browser-harness spec (`@visual` if layout)                                                                                                                                           | `src/__tests__/playwright/`                                                     |
| Context menu / shortcut / clipboard / activation / save | E2E spec                                                                                                                                                                             | `src/__tests__/e2e/`                                                            |
| New command, menu, view or setting in `package.json`    | The contract tests still pass (`commandContributions`, `flowHomeContributions`, `packageNls`); a behaviour test for the command                                                      | `src/__tests__/architecture/`, `src/__tests__/features/`                        |
| Status indicator / sidebar view                         | `flowStatusModel` test for each state; `flowStatusBar` broadcast test; surface parity in `src/__tests__/architecture/webviewSurfaceChrome.test.ts` / row-builder test for each state | `src/__tests__/features/`, `src/__tests__/architecture/`                        |
| New or changed lint script                              | Jest against a fixture tree (the script reads a `*_ROOT` env var)                                                                                                                    | `harness/tests/` (harness lints), `src/__tests__/architecture/` (app contracts) |
| Agent docs only                                         | `npm run lint:docs` (pointers resolve)                                                                                                                                               | —                                                                               |
| Refactor (no behaviour change)                          | All existing tests still pass                                                                                                                                                        | —                                                                               |

## Validation feedback loop

Kamran hand-tests catch what spec-vs-fixture tests miss. Keep the loop closed:

- **Journey acceptance.** New user-facing specs (created after 2026-12-29;
  see `harness/docs/WORKFLOW.md § Validation feedback loop`) declare
  `**Surfaces**:` and at least one Journey AC that starts from the shipped
  default/first-run state and runs through the real entry surface.
- **Catalogue contracts.** Every command in a catalogue whose behaviour shares a
  contract (for example slash trigger consumption) is enumerated from the live
  registry at runtime and exercised through the real dispatcher, on confirm and
  cancel, with dialogs/pickers/composer mocked. Hand-maintained allowlists of
  contract-breakers are banned.
- **Default state.** A default-off flag gating a user-facing surface needs a
  recorded owner decision and hand-test instructions naming the flag.
- **Escaped defects.** Every hand-test escape gets an entry in
  `harness/state/escaped-defects.json` with one classification (`spec-gap`,
  `seam-untested`, `fixture-scale`, `default-state`, `visual-judgement`), its
  fixing spec/lane and the regression test path that now catches it (or an
  honest test-pending reason); `lint:specs` checks the linked paths exist.
- **Finish report.** Start with journey evidence, viewed screenshots, default
  state and residuals before test counts; "gate green" alone is not done
  (`harness/docs/ACCEPTANCE.md § Finish report`).

## Test quality rules

- **Test behaviour, not implementation.** Assert outputs and side effects, not
  private state.
- **A regression test must fail before the fix.** Prove it: set the fix aside,
  run the test, watch it fail, restore.
- **Every regression test carries a comment** naming the bug it prevents.
- **One concept per test.** A test checking ten things documents nothing.
- **Never mock what has a real in-memory equivalent.** `GraphDatabase` takes
  test data; a real TipTap `Editor` runs in jsdom. Use them.
- **No** `as any` **to force a test green**, except the one documented seam
  (`setContent(md, { contentType: "markdown" } as any)`) that TipTap's types
  don't expose.
- **Deterministic only.** No real network, no wall-clock sleeps as
  synchronisation (use `waitForFunction` / `expect(...).toBeVisible()`), no
  reliance on machine locale.

Anti-slop checklist:

- Don't assert a function "was called" when you can assert the actual output.
- Don't snapshot huge blobs you won't read; assert the thing that matters.
- Don't add a test that passes whether or not the code is correct (e.g.
  asserting a mock returns what you told it to return).
- Don't duplicate a lower-layer test at a higher layer "to be safe" — slower,
  proves nothing new.
- Don't leave a `.only`, a skipped test, or a `console.log` behind.

## Verification gates — run before saying "done"

```bash
npm run gate           # required levels from harness/config/validation.json:
                       # build:debug, lint:all, Jest, Playwright @smoke,
                       # E2E @smoke, plus test:visual for UI changes
```

Each level is one `npm run` script. `npm run gate` prints a pass/fail line with
its duration per level and stamps HEAD with the results and platform. The
individual shortcuts remain `npm run precommit` (`lint:all` + Jest) and
`npm run build:debug`.

`lint:all` runs its checks in parallel: `typecheck` (tsc over `src` and
`harness/tests`), `lint` (ESLint + Prettier on `src/`), `lint:css`,
`lint:design-tokens-doc`, `lint:phosphor-icons`, `lint:export-palette`,
`lint:lm-tools`, `lint:arch`, `lint:cycles`, `lint:message-contracts`,
`lint:command-registration`, `lint:docs`, `lint:specs`,
`lint:acceptance`, `lint:evals`, `lint:untracked-imports`, `lint:encoding`,
`lint:test-waits`, `lint:ratchet-increase`, `lint:dead-code`.
ts-jest transpiles tests using `tsconfig.json`'s `isolatedModules`; `typecheck`
is the pass that reports TypeScript errors.

**There is no CI that runs tests or lints.** The only workflow,
`.github/workflows/release-docs.yml`, publishes the docs site when a GitHub
Release is published. The pre-commit hook runs a subset and pre-push runs
nothing on `develop` (a fast path; the release script runs the full gate before
tagging) ([WORKFLOW.md](WORKFLOW.md) § Git hooks), so the commands above, run by
you, are the gate.

Then, matched to what you changed:

```bash
npm run test:playwright                            # full browser harness
npm run test:visual                                 # layout / CSS
npm run test:e2e -- <spec>                          # menus/shortcuts/clipboard/activation/save
npm run test:e2e:smoke                              # mandatory @smoke E2E subset
npm run gate:release                                # full Playwright + full E2E before release
```

**Gotcha: `verify-build` rejects debug builds.** `scripts/verify-build.js`
fails if any `.map` file is in `dist/`, so it always fails after
`npm run build:debug`. Run it after a release build (`npm run
build:release:no-test`, or `build:release`, which runs it). It also checks
`dist/icons/` (index + one glyph file per SVG set).

## "Am I allowed to ask the user to test this?"

Only for behaviour no layer can assert (prose quality, model usefulness, a
visual judgement no snapshot captures), **and** only after you've automated
everything around it and said so, naming exactly what's left and why. For
anything mechanical (menu appears, copy/paste, save, markdown round-trip), the
answer is **no: write the E2E or unit test.**

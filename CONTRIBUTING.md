# Contributing to Flow

Welcome! This guide covers how to get started and how to report bugs, suggest features and submit code. Developer workflow details live in the agent docs, which are the single source of truth for humans and AI agents alike.

## Table of Contents

1. [Quick Start](#quick-start)
2. [Project Architecture](#project-architecture)
3. [Development Workflow](#development-workflow)
4. [How to Contribute](#how-to-contribute)
5. [Getting Help](#getting-help)

## Quick Start

```bash
git clone https://github.com/kamransethi/Flow.git
cd Flow
npm install            # also installs the git hooks
npm run build:debug
npm run watch:debug    # auto-rebuild on changes
# In VS Code: press F5 to launch the Extension Development Host
```

> **F5 note — the Left Panel is off by default.** Flow Home (the spec 246
> one-column Left Panel) sits behind `flow.home.enabled`, default `false`.
> It is not in Flow's own Settings UI and its Command Palette commands stay
> hidden while the flag is off, so an F5 window shows no panel until you
> turn it on: in the Extension Development Host window press **Ctrl+,**
> (Cmd+, on macOS), stay on the **User** tab, search `flow.home.enabled`
> and tick it, then click the Flow icon in the Activity Bar (reload the
> window once if the icon is missing). The current build is one scrolling
> column with no tabs; Note / Workspace / Skills / Setup tabs mean you are
> looking at a stale build. Full RC procedure:
> [`harness/docs/WORKFLOW.md`](./harness/docs/WORKFLOW.md), "RC hand-test
> checklist".

Prerequisites (Node.js, npm, VS Code versions) are in [`harness/docs/WORKFLOW.md`](./harness/docs/WORKFLOW.md) under "Prerequisites and setup".

## Project Architecture

The extension runs in two processes that talk only through typed `postMessage` calls:

- **Extension Host** (Node.js): `src/extension.ts`, `src/editor/`, `src/features/`, `src/core/`, `src/services/`
- **Webview** (sandboxed Chromium): `src/webview/` (TipTap editor, custom nodes in `src/webview/extensions/`, toolbar in `src/webview/BubbleMenuView.ts`)

The VS Code `TextDocument` is the source of truth. The host sends the content to the webview, and the webview sends debounced edits back to be applied to the document.

For the module map, data flows and where new code goes, see [`harness/docs/ARCHITECTURE.md`](./harness/docs/ARCHITECTURE.md) and the "Where new code goes" table in [`AGENTS.md`](./AGENTS.md). Existing contracts and registries are catalogued in [`harness/docs/ABSTRACTIONS.md`](./harness/docs/ABSTRACTIONS.md). Design decisions — app and agent harness — are recorded in [`docs/adr/`](./docs/adr/README.md).

## Development Workflow

Contributor rules and workflow are maintained in one place each, so they do not drift:

| Topic | Where |
| ----- | ----- |
| Rules, invariants, where new code goes, definition of done | [`AGENTS.md`](./AGENTS.md) |
| Setup, build and run, branching, commit format, git hooks, specs, ADRs, releases | [`harness/docs/WORKFLOW.md`](./harness/docs/WORKFLOW.md) |
| Which tests to write and how to run them (Jest, Playwright, VS Code E2E) | [`harness/docs/TESTING.md`](./harness/docs/TESTING.md) |
| UI, styling tokens and user-facing feedback patterns | [`harness/docs/DESIGN.md`](./harness/docs/DESIGN.md) |

Before you commit, run:

```bash
npm run precommit     # lint + unit tests, must be green
npm run build:debug   # must compile
```

Do not bypass the git hooks (`--no-verify`). If a check fails, fix the cause.

## How to Contribute

### Report Bugs

1. Check [existing issues](https://github.com/kamransethi/Flow/issues)
2. **Record a screen video** using CMD+Shift+5 or a similar tool showing the bug
3. Create a new issue with:
  - Clear title and description
  - **Screen recording link (required)**: it makes issues much easier to visualize and reproduce
  - Steps to reproduce
  - Expected vs actual behavior
  - VS Code version and OS
  - Screenshots (optional, to supplement the video)

### Suggest Features

1. Check existing feature requests
2. Open a [GitHub Discussion](https://github.com/kamransethi/Flow/discussions)
3. Describe the problem it solves
4. Provide examples/mockups if possible

### Planning Workflow

No extra tooling is needed. When you ask an agent (or a teammate) to build something, the flow is:

1. **Questions**: clarify scope, behaviour, edge cases and acceptance before coding
2. **Architecture**: check existing abstractions, recipes, runtime boundaries, invariants and settled decisions
3. **Plan**: a short technical plan (approach, files, tests, risks) shown for approval
4. **Build**: the smallest complete change, test-first at the right layer, with the gate green

The project principles live in [`AGENTS.md`](./AGENTS.md) and the agent docs under [`harness/docs/`](./harness/docs/WORKFLOW.md).

### Submit Code

1. **Fork** the repository
2. **Create a branch** (naming and worktree conventions are in [`harness/docs/WORKFLOW.md`](./harness/docs/WORKFLOW.md))
3. **Plan first** (recommended): settle the questions and architecture, then agree on the plan before coding
4. **Write tests** for your changes ([`harness/docs/TESTING.md`](./harness/docs/TESTING.md))
5. **Make changes** following the rules in [`AGENTS.md`](./AGENTS.md)
6. **Run** `npm run gate`
7. **Commit** using the format in [`harness/docs/WORKFLOW.md`](./harness/docs/WORKFLOW.md)
8. **Push** your branch and **open a Pull Request** (include the plan if helpful for context)

Contributors use plain git branches and PRs. The `feature:start`, `feature:finish` and `wave:*` scripts are maintainer workflow for this repo's local `develop`; you don't need them.

### Pull Request Checklist

- [ ] Tests added/updated and passing
- [ ] `npm run precommit` passes
- [ ] `npm run build:debug` succeeds
- [ ] Documentation updated if needed
- [ ] Commit messages follow the format in `harness/docs/WORKFLOW.md`
- [ ] PR description explains changes
- [ ] **Screen recording included** (for UI changes, bug fixes, or new features):
  - Before state (if fixing a bug)
  - After state (showing the fix/feature working)
  - Upload to [Loom.com](https://www.loom.com) or similar and paste the link in the PR

## Getting Help

- **GitHub Repository**: [Flow](https://github.com/kamransethi/Flow)
- **GitHub Discussions**: [Ask questions](https://github.com/kamransethi/Flow/discussions)
- **Issue Tracker**: [Report bugs](https://github.com/kamransethi/Flow/issues)

### Useful Resources

- [VS Code Extension API](https://code.visualstudio.com/api)
- [TipTap Documentation](https://tiptap.dev/docs)
- [ProseMirror Guide](https://prosemirror.net/docs/guide/)

## Code of Conduct

Be respectful, inclusive, and professional. We're building a welcoming community for all contributors.

**Thank you for contributing!**

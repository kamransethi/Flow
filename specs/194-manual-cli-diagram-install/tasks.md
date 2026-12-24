# Tasks: manual-cli-diagram-install

**Input**: [spec.md](spec.md), [plan.md](plan.md)

## Phase 1: Implementation

- [x] T001 Remove the managed install contract: delete installer service and progress helper, remove install message types/payloads, `canInstall`, managed probing, and activation wiring (FR-003)
- [x] T002 Simplify diagram install metadata to `docsUrl`, update the registry generator and regenerate the registry/package entries (FR-003)
- [x] T003 Reduce the webview error model and client to manual install: Open download page, Check again, render-only client, fence and file-editor call sites (FR-001, FR-002)
- [x] T004 Update Doctor hint, README, diagrams site doc, ADR 0021/0024 and add ADR 0028; regenerate ADR catalog (FR-004)

## Phase 2: Verification

- [x] T005 Rewrite model/client/handler/service/registry Jest tests, delete installer tests, update Playwright panel/fence specs (FR-001, FR-002, FR-003, FR-004; AC-001, AC-002, AC-003, AC-004)
- [x] T006 Run focused tests, `flow-review`, then `npm run gate` and matched Playwright specs (FR-001, FR-002, FR-003, FR-004; AC-001, AC-002, AC-003, AC-004)

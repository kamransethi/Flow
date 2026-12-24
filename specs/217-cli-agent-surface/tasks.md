# Tasks: cli-agent-surface

**Input**: [spec.md](spec.md), [plan.md](plan.md)

## Phase 1: Implementation

- [x] T001 Write assessment comparison and spec docs (FR-010)
- [x] T002 Add vscode-free CLI install service with shims, version-gated copy and PATH planning (FR-001, FR-002)
- [x] T003 Add `Flow: Install flow CLI` command, activation auto-install and Doctor check (FR-003, AC-002)
- [x] T004 Add CLI note content/mtime, always-on full-text cache, and non-zero missing/ambiguous exits (FR-004, FR-005, FR-007, AC-003, AC-005)
- [x] T005 Add shared atomic update/append note operations and CLI commands (FR-006, AC-004)
- [x] T006 Add `flow mcp` stdio JSON-RPC server over CLI commands (FR-008, AC-006)
- [x] T007 Add MCP client config service and `Flow: Connect agents (MCP)` command (FR-009, AC-006)
- [x] T008 Update help, docs site, README, CHANGELOG, ADR 0037 and amend ADR 0023/0016 (FR-010)

## Phase 2: Verification

- [x] T009 Jest tests for CLI install, commands, CLI changes, note content, MCP and config (FR-001..FR-009, AC-001..AC-006)
- [x] T010 Architecture/doc lints, `flow-review`, and `npm run gate` (FR-010, AC-007)

## Phase 3: Usability follow-up (sandbox review)

- [x] T011 Fix BOM frontmatter, unified MCP vault guard, implicit-cwd container guard, MCP args, missing-target errors, property filter and low findings (FR-004..FR-009, AC-003..AC-006)
- [x] T012 Add CLI/MCP/core regression tests and keep the sandbox usability report in the spec folder (FR-004..FR-010, AC-007)
- [x] T013 Run `flow-review`, architecture/doc lints and `npm run gate` on the follow-up (FR-010, AC-007)

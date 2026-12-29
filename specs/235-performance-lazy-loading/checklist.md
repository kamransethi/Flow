# Requirements checklist: performance-lazy-loading

- [x] Phase 0 spike evidence (metafile audit, Mermaid on-demand prototype, cache-bust assessment, retain state proof, activation/index/tab heap measurements) is tracked under this spec folder with harness scripts and JSON.
- [x] Spec 235 is provisional; 234 reserved for D2 hybrid was not created; specs 232 and 233 untouched; local commits `3e6bbb5`, `97a1002`, `c2e186e` preserved; no publish, no M8ven email/GitHub App/badge, no credential/env reads, model unchanged.
- [x] G1-G4 recommendations with evidence are recorded in `spec.md`; owner approval and plan are pending; no implementation landed.
- [x] Plan names Phase 1 P0 / Phase 2 P1 / Phase 3 P2, gates G1-G4, test layers and files/areas touched.
- [x] Eager-JS budget proposal records single gated number (6,000,000 bytes), current measured value, P0/P1 projection and enforcement point.
- [x] Owner answers G1-G4 and approves the plan (2026-12-28 17:38 EST; G2 requires persisted undo/redo history before Markdown retain-off) before Phase 1 starts.
- [x] FR-001/AC-001 Mermaid lazy loading: plain tab loads no Mermaid (final webview 4,616,744 B; live capture 4,615,704 B), fence/linked .mmd/on-demand reload works, lazy init + skeleton/error tests green.
- [x] FR-002/AC-002 Build-versioned asset token replaces Date.now(); stable across tabs, changes with version; cache reuse evidence recorded.
- [x] FR-003/AC-003 Retain policy implemented: Markdown retain-off with scroll/selection/dirty/undo/redo restore and flush-on-hide proof; read-mostly drop; unsaved-transient keep; tests green.
- [x] FR-007/AC-007 Eager-JS P0 gate <=7,700,000 B enforced in bundleBudgets/verify-build (final measured 7,692,877 B) with tests; P1 hard gate 6,000,000 B remains staged.
- [ ] FR-004/AC-004 Host side-bundle split with thin registrations/progress, eager extension <=1.2 MB, budgets/presence checks green (Phase 2 P1).
- [ ] FR-005/AC-005 Deferred indexing with idle start/cache/yield and 1k/10k measurements green (Phase 2 P1).
- [ ] FR-006/AC-006 Webview barrel removed/lazy loaders added, metafile reduction verified, budgets green (Phase 2 P1).
- [ ] FR-008/AC-008 Phase 3 VSIX prune/dedupe, Graphviz WASM, D2 ADR decision, budgets/tests green (Phase 3 P2).
- [x] P0 docs/changelog/ADR 0040 updated; `flow-review` rounds 1-5 completed (`review.md`) and full `npm run gate` passed on `caf0e9f` (see session handoff); P1/P2 status remains planned.

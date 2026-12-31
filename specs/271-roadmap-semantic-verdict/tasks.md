# Tasks: roadmap-semantic-verdict

**Input**: [spec.md](spec.md), [plan.md](plan.md)

## Phase 1: Implementation

- [x] T001 Add one Later item to `ROADMAP.md` for the semantic search not-found verdict citing spec 165 and `src/core/graph/queries/semantic.ts` (FR-001, FR-002, AC-001, AC-003)

## Phase 2: Verification

- [x] T002 Run the documentation-tier gate and resolve lint/link issues (FR-002, AC-002)

## Phase 3: Post-landing

- [x] T003 Refresh the FlowIntel index after landing and prove a roadmap query returns the new item at indexed SHA equal to `origin/develop` (FR-003, AC-003)

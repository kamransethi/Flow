# Review — spec 236 public-tree-cleanup (tree cleanup)

- **Scope**: branch `public-tree-cleanup` against base `9a71541` (reviewed
  cleanup HEAD `8dc28c3`, 77 changed files; tree cleanup before history
  rewrite).
- **Reviewer**: one bounded fresh general subagent
  (`ses_d40c488c4ffeO8pHpww6WNSuqZ`), read-only, ~18 call cap, no nested
  agents; inspected spec/plan, `copyGuards.test.ts`, `listingManifest.test.ts`,
  changed acceptance evidence metadata, docs/specs/state reference fixes and
  skills copies.
- **Focused evidence**: 5 Jest suites / 40 tests passed; themes Playwright
  14/14; `acceptance:verify` 001 themes 11 rows and 208 evening 2 rows
  verified; `lint:docs`/`lint:specs`/`lint:acceptance`/`lint:encoding` green.

## Findings and resolutions

| Severity | Finding | Resolution |
| --- | --- | --- |
| Medium | `specs/229-cli-mcp-release-readiness/review.md:11` still listed the deleted `release-checklist.md` in its inspected-files brace list (missed because it was brace-expanded, not a literal filename). | Fixed: updated the inspected list to `{spec,plan,audit}.md`; broadened search confirms no other live reference. |
| Low | Guard scanned only a text-extension allowlist, so an extensionless or uncommon text file could bypass it. | Fixed: scans every tracked non-binary file (explicit binary extension skip + NUL-byte sniff) apart from the documented lockfile/allowlist; fixture test now also proves an extensionless text file is caught and a NUL-containing `.bin` is skipped. |

## Residual risk

- Rendered screenshot pixels were not visually re-reviewed, only regenerated
  evidence/hash metadata; the screenshot refresh came from the existing
  Playwright checks.
- The pre-rewrite review does not cover the subsequent history rewrite; that
  is verified separately in [history-rewrite.md](history-rewrite.md).

# Implementation Plan: tier1-listing-fix

Spec: `specs/227-tier1-listing-fix/spec.md`
Status: Draft, blocked on the six owner decisions in the spec.

## Approach

1. Record the owner's answers to the decisions gate (display name, entity/
   copyright/provenance owner, icon direction, CLI/MCP ship-or-strip,
   comparison-table comfort, listing fields) in the spec or a verification
   note. Do not edit implementation files before this.
2. README: move install links and a 2-minute try above the feature overview,
   keep the contents list accurate, replace feature claims with claims true
   of the published build, add the approved dated comparison if approved, and
   link the provenance credit.
3. Metadata: trim `package.json` keywords to <=30 accurate terms, set
   specific categories, add `galleryBanner` and `qna`, update
   `package.nls.json` description/display name per decision.
4. Provenance and hygiene: update `THIRD_PARTY_LICENSES.md` and/or
   `LICENSE.md` per owner/legal decision, align `SECURITY.md`, fix the chat
   participant mention, replace/compress `media/readme/graph.gif` if approved;
   leave `icon.png` to the separate icon track unless explicitly folded in.
5. Checks: manifest assertions, README link/media check, clean-profile
   install smoke, gate. Then release and publish to Marketplace and Open VSX
   only with explicit approval, and verify live listings and record evidence.

## Files and layers

- Docs/manifest files only: `README.md`, `package.json`, `package.nls.json`,
  `THIRD_PARTY_LICENSES.md`, `LICENSE.md`, `SECURITY.md`,
  `media/readme/graph.gif`.
- No TypeScript/webview behaviour change is planned; if a manifest change
  alters generated files, regenerate them through their generator.

## Testing layer

`harness/docs/TESTING.md § Which layer verifies your change?`: manifest/link
checks plus clean-profile VS Code install smoke and live registry
verification. No unit-test layer is needed for copy/metadata, but the gate
still runs per `harness/config/validation.json`.

## Risks

- Publishing stale claims or provenance wording has legal/trust impact; the
  decisions gate blocks that.
- Registry metadata validation limits (keyword count, category list, gallery
  banner colour, qna URL) must be checked before publish.
- Changing `package.nls.json` affects generated settings or docs references;
  check generated-file lints.
- Clean-profile smoke can need network access to the registries; fall back to
  the VSIX path if Marketplace/Open VSX is slow.

## Out of scope

- Phase 1 implementation; icon redesign; social preview upload; demo
  script/video; public posts; docs-site deploy; secrets.

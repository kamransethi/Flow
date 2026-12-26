# Implementation Plan: tier1-listing-fix

Spec: `specs/227-tier1-listing-fix/spec.md`
Status: Draft, blocked on the three remaining owner decisions in the spec; icon C direction, final display name and CLI/MCP ship decision resolved 2026-12-26.

## Approach

1. Record the owner's answers to the remaining decisions gate
   (entity/copyright/provenance owner, comparison-table comfort, listing
   fields) in the spec or a verification note; icon direction (Icon C —
   Knowledge wave), final display name (Flow Studio - Visual Markdown,
   Diagrams and Knowledge Management, verbatim, 64 chars measured; supersedes
   Flow Studio - Markdown, Drawing and Knowledge Management) and CLI/MCP
   (ship in the next release, then this listing fix; publish gate unchanged)
   are resolved (2026-12-26). Do not edit implementation files before the
   three remaining answers.
2. README: ship CLI/MCP in the next release first (spec 229), then move
   install links and a 2-minute try above the feature overview, keep the
   contents list accurate, replace feature claims with claims true of the
   published build, add the approved dated comparison if approved, and link
   the provenance credit.
3. Metadata: trim `package.json` keywords to <=30 accurate terms, set
   specific categories, add `galleryBanner` and `qna`, update
   `package.nls.json` description/display name using the final display name
   verbatim (**Flow Studio - Visual Markdown, Diagrams and Knowledge
   Management**) and the approved description; description + keywords
   compensate for the display name's remaining missing SEO terms (WYSIWYG,
   VS Code, editor, etc.) per the spec.
4. Provenance and hygiene: update `THIRD_PARTY_LICENSES.md` and/or
   `LICENSE.md` per owner/legal decision, align `SECURITY.md`, fix the chat
   participant mention, replace/compress `media/readme/graph.gif` if approved;
   replace `icon.png` with the approved Icon C asset per the patch plan below.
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

## Icon replacement patch plan

Not applied yet: packaged `icon.png` stays unchanged until Tier 1
implementation is approved.

- **Source and sizes**: replace root `icon.png` with
  `specs/227-tier1-listing-fix/assets/flow-icon-c-1024.png` (1024×1024,
  square, RGBA); keep the `package.json` `"icon": "icon.png"` path unchanged.
  The same folder also holds the 512/256/128/64/32 exports
  (`flow-icon-c-512.png`, `flow-icon-c-256.png`, `flow-icon-c-128.png`,
  `flow-icon-c-64.png`, `flow-icon-c-32.png`) and `preview-sheet.png`.
  Regenerate all assets with
  `python specs/227-tier1-listing-fix/assets/make_production.py` (Pillow;
  font fallback affects only preview/social text, not the icon master).
- **Validation**: square 1024×1024; legible at actual 32px on dark and light
  listing backgrounds via `specs/227-tier1-listing-fix/assets/preview-sheet.png`;
  `npm run package:smoke` / `vsce` package check confirms the VSIX contains the
  new `icon.png`; clean-profile install smoke per FR-010/AC-010 (install the
  VSIX in a clean VS Code profile, open a Markdown file, run the feature tour,
  check export/open paths); then live listing verification after the approved
  release publish.
- **Social-preview draft**: `specs/227-tier1-listing-fix/assets/github-social-preview-1280x640.png`
  (1280×640, Icon C + promise line) is a draft awaiting Kamran approval; no
  upload without that approval.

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

- Phase 1 implementation; further icon redesign; packaged `icon.png`
  replacement before listing-fix implementation approval; social preview
  upload; demo script/video; public posts; docs-site deploy; secrets.

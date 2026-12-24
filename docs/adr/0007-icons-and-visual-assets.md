---
id: "0007"
title: "Icons and visual assets"
status: active
date: "2026-06-26"
---

# ADR 0007 — Icons and visual assets

## Rule

Give every toolbar icon an inline SVG mapping where one exists; use the codicon font only for names with no SVG equivalent. Never use an empty-string fallback: every toolbar button must render something visible.

- Map codicon names to SVG keys in `CODICON_TO_SVG` in `src/webview/utils/toolbarIcons.ts`; the SVGs live in `TIPTAP_ICONS` in `src/webview/icons/tiptapIcons.ts`.
- `toolbarIcons.ts` renders the SVG first, then the codicon font class, then the text `fallback`.
- Codicon-dependent icons (for example `info`, `warning`, `list-flat`, `kebab-vertical`) stay annotated as such; the set should shrink as SVGs are added.
- The text-color button is the letter "A" by design and is exempt. This toolbar rule is separate from the picker icon sets below, which govern picker and panel icons, not toolbar buttons.

Icon data is generated at build time from pinned devDependencies and fetched lazily by the webview. Do not add an icon library as a runtime dependency or bundle glyphs into `webview.js`.

- Sources: `@vscode/codicons`, `@iconify-json/ph`, `@iconify-json/fa6-{solid,regular,brands}`, `@phosphor-icons/core` (tags). Upgrading an icon set is a devDependency bump plus a rebuild. Codicons ship as the package font and CSS.
- The build writes `dist/icons/index.json` (names, tags, categories, Phosphor weight bitmask) and one glyph file per SVG set (`scripts/lib/iconAssets.js`).
- The host passes the directory's webview URI as `window.flowIconAssetsBaseUri`. The webview fetches the index when a picker opens and a set's glyph file the first time one of its icons renders; both are cached for the session. No CSP change.
- `src/shared/iconRef.ts` owns icon identity: id `check` / `ph:rocket-bold`; Markdown `:check:` / `:icon[ph:rocket-bold]:`. Bare codicon forms stay valid.
- One picker, `src/webview/utils/iconPicker.ts`, serves every caller; callers choose the sets offered. Panels and frontmatter `icon:` (`icon: ph:acorn`; bare `rocket` is a codicon) offer every set. Quick Prompts stay codicon-only because the AI toolbar menus draw icons with the codicon font.
- Unknown or unloadable icons are preserved verbatim and render as a missing-icon glyph; data is never dropped. The Markdown linter reports unknown ids (FM010, ADR 0005).
- A future large static webview dataset follows the same pattern: generated JSON under `dist/`, host-injected URI, lazy cached fetch.
- Font Awesome Free icons are CC BY 4.0 and require attribution, shipped with the extension. Viewers outside this editor show the shortcode as literal text.

## Enforcement

`scripts/verify-build.js` fails the build if `dist/icons/index.json` or a glyph file is missing, unparsable or empty for a set. The toolbar SVG-order and fallback rules: review only.

## Why

SVG is inlined at build time and has no runtime load dependency; if the codicon font fails to load (CSP, webview lifecycle), every font-only icon disappears and the button becomes invisible. Bundling every glyph or icon font would bloat `webview.js` and cannot be subset per document, while fetching from a CDN needs a CSP change and breaks offline use. The icon data is a few MB raw, so lazy local files cost nothing until used.

## Consequences

- After editing `toolbarIcons.ts` or `tiptapIcons.ts`, rebuild the webview (`npm run build:webview:debug`) to see the change.
- Icons with no SVG equivalent remain codicon-dependent until SVGs are added.

## Alternatives rejected

- Codicon font only for toolbar icons: every icon exposed to font-load failure. SVG only: blocks icons that exist only as codicons.
- `@locaop/icon-picker`: unmaintained, React 17 peers, pulls every glyph into the bundle. Icon fonts / React icon components: same bundle problem. CDN or server download on demand: CSP change, breaks offline.

#!/usr/bin/env node
/**
 * harness/checks/lint-architecture.js
 *
 * Audits TypeScript source files for architectural violations.
 * Run via:  npm run lint:arch
 * Auto-runs in: npm run precommit (via npm run lint:all)
 *
 * Rules
 * ──────
 *  1-2. shared/webview boundaries live in .dependency-cruiser.cjs (lint:cycles)
 *  4. src/editor/handlers/ files must be named *Handler.ts
 *  5. Handler files must have a corresponding test file in src/__tests__/
 *  6. src/webview/features/ files cannot cross-import from each other
 *     (they must go through src/webview/core/ or src/shared/)
 *  14. modal-backdrop-no-close (warning) — a darkened-backdrop overlay must
 *      never close/hide on backdrop click; see harness/docs/DESIGN.md § 7 (Dialogs)
 *  15. webview-html-shell — host webview pages use src/editor/webviewShell.ts
 *      (the one CSP/document builder and nonce generator)
 *  16. diagram-cli-seam — only src/core/graph/diagramCli.ts runs registered
 *      diagram CLIs (command names from diagramFormats.json)
 *  17. long-running-operation — user-triggered long operations use
 *      startLongRunningOperation (src/core/longRunningOperation.ts)
 *  18. raw-create-webview-panel — only src/editor/flowPanel.ts opens panels
 *  19. raw-init-injection — only src/editor/webviewShell.ts injects FLOW_*_INIT
 *
 * Spec 145 ratchets (ADR 0012, shrink-only baselines): raw-post-message,
 * show-message, output-channel, debug-spec, and eslint-baseline (keeps
 * eslint.config.js's exemption lists honest). literal-message-type, host-console
 * and innerhtml-unescaped are strict at zero since spec 179.
 */

"use strict";

const fs = require("fs");
const path = require("path");

// LINT_ARCH_ROOT lets tests point the linter at a fixture source tree;
// LINT_ARCH_RULES (comma-separated rule ids) runs only those rules.
const ROOT = process.env.LINT_ARCH_ROOT
  ? path.resolve(process.env.LINT_ARCH_ROOT)
  : path.join(__dirname, "..", "..");
const SRC = path.join(ROOT, "src");
const { parseImports, resolvedImports } = require("../lib/importGraph");

// ── Helpers ───────────────────────────────────────────────────────────────

function walk(dir, exts = [".ts"]) {
  const results = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walk(full, exts));
    } else if (exts.some((e) => entry.name.endsWith(e))) {
      results.push(full);
    }
  }
  return results;
}

function readImports(filePath, { excludeTypeOnly = false } = {}) {
  const content = fs.readFileSync(filePath, "utf8");
  const imports = [];
  // Match static import and require() calls, capturing whether it's `import type`
  const re =
    /(import\s+type\s+[^'"]*from\s+|import\s+(?:[^'"]*\s+from\s+)?|require\s*\(\s*)['"]([^'"]+)['"]/g;
  let m;
  while ((m = re.exec(content)) !== null) {
    const isTypeOnly = m[1].trimStart().startsWith("import type");
    if (excludeTypeOnly && isTypeOnly) continue;
    imports.push(m[2]);
  }
  return imports;
}

function rel(filePath) {
  return path.relative(ROOT, filePath).split(path.sep).join("/");
}

/** Forward-slash key for an allowlist written with path.join (Windows-safe). */
function relKey(filePath) {
  return filePath.split(path.sep).join("/");
}

// ── Rule 1: src/shared/ imports no other src/ layer ───────────────────────

// ── Rule 4: handler naming convention ─────────────────────────────────────
// New files in src/editor/handlers/ must end in Handler.ts or Handlers.ts.
// Existing files that use other conventions are grandfathered (warnings only).

const GRANDFATHERED_HANDLERS = new Set([
  "fileHandlers.ts",
  "gitHandlers.ts",
  "imageHandlers.ts",
  "spellCheckHandlers.ts",
  "uiHandlers.ts",
  "fileUrlHandler.ts",
]);

function checkHandlerNaming(warnings) {
  const handlersDir = path.join(SRC, "editor", "handlers");
  if (!fs.existsSync(handlersDir)) return;

  for (const file of walk(handlersDir)) {
    const base = path.basename(file);
    if (base === "index.ts") continue;
    if (GRANDFATHERED_HANDLERS.has(base)) continue;
    if (!base.endsWith("Handler.ts") && !base.endsWith("Handlers.ts")) {
      warnings.push({
        rule: "handler-naming",
        file: rel(file),
        message: `New files in src/editor/handlers/ must be named *Handler.ts or *Handlers.ts — found: "${base}"`,
      });
    }
  }
}

// ── Rule 5: handlers must have test coverage ──────────────────────────────

function checkHandlerTestCoverage(errors) {
  const handlersDir = path.join(SRC, "editor", "handlers");
  const testsDir = path.join(SRC, "__tests__");
  if (!fs.existsSync(handlersDir)) return;

  // Build a set of all test filenames (basename only, normalized)
  const testFiles = new Set(
    walk(testsDir).map((f) =>
      path
        .basename(f)
        .replace(/\.test\.ts$/, "")
        .replace(/\.ts$/, ""),
    ),
  );

  for (const file of walk(handlersDir)) {
    const base = path.basename(file, ".ts");
    if (base === "index") continue;
    // Accept camelCase or lowercase variants
    const stem = base.replace(/Handler$/, "");
    const covered =
      testFiles.has(base) ||
      testFiles.has(stem) ||
      testFiles.has(stem.charAt(0).toLowerCase() + stem.slice(1)) ||
      testFiles.has(base.charAt(0).toLowerCase() + base.slice(1));

    if (!covered) {
      errors.push({
        rule: "handler-test-coverage",
        file: rel(file),
        message: `No test file found for handler "${base}". Add a test in src/__tests__/.`,
      });
    }
  }
}

// ── Rule 7: mark-parity — applyMarks cases must be consistent ────────────
// The canonical set of mark types lives in markUtils.ts. Renderer files must
// not re-introduce private `case "X":` mark handling.

function extractMarkCases(fileContent) {
  const re = /case\s+["'](\w+)["']\s*:/g;
  const types = new Set();
  let m;
  while ((m = re.exec(fileContent)) !== null) {
    types.add(m[1]);
  }
  return types;
}

function checkMarkParity(errors) {
  const htmlRendPath = path.join(
    SRC,
    "features",
    "documentSerializer",
    "renderers",
    "htmlRenderer.ts",
  );
  if (!fs.existsSync(htmlRendPath)) return;
  const rendTypes = extractMarkCases(fs.readFileSync(htmlRendPath, "utf8"));
  for (const t of rendTypes) {
    errors.push({
      rule: "mark-parity",
      file: rel(htmlRendPath),
      message: `htmlRenderer.ts contains a private mark case "${t}" — all mark cases must live in markUtils.ts only.`,
    });
  }
}

// ── Rule 6: webview/features/ cross-imports ───────────────────────────────
// Only fires when a file INSIDE a named subdirectory imports from a DIFFERENT
// named subdirectory. Flat files in features/ importing from subdirectories
// are allowed (they are glue code, not a feature module boundary violation).

function checkWebviewFeaturesCrossImport(errors) {
  const featuresDir = path.join(SRC, "webview", "features");
  if (!fs.existsSync(featuresDir)) return;

  const featureModules = new Set(
    fs
      .readdirSync(featuresDir, { withFileTypes: true })
      .filter((e) => e.isDirectory())
      .map((e) => e.name),
  );

  if (featureModules.size === 0) return;

  for (const file of walk(featuresDir)) {
    const relToFeatures = path.relative(featuresDir, file);
    const parts = relToFeatures.split(path.sep);
    // Only files that are INSIDE a subdirectory (depth >= 2)
    if (parts.length < 2) continue;
    const fileFeature = parts[0];
    if (!featureModules.has(fileFeature)) continue;

    for (const imp of readImports(file)) {
      if (!imp.startsWith(".")) continue;
      const resolved = path.resolve(path.dirname(file), imp);
      const resolvedRel = path.relative(featuresDir, resolved);
      const targetParts = resolvedRel.split(path.sep);
      const targetFeature = targetParts[0];
      if (
        !resolvedRel.startsWith("..") &&
        targetFeature !== fileFeature &&
        featureModules.has(targetFeature)
      ) {
        errors.push({
          rule: "features-cross-import",
          file: rel(file),
          message: `Feature module "${fileFeature}" imports directly from feature module "${targetFeature}". Route through src/webview/core/ or src/shared/ instead — found: "${imp}"`,
        });
      }
    }
  }
}

// ── Rule 8: config-bypass — only extensionConfig.ts reads raw VS Code config ──
// Spec 105 (webview-architecture-consolidation): `src/config/extensionConfig.ts`
// documents itself as "the only file that may reference the raw string
// flow" and the only file that should call
// `vscode.workspace.getConfiguration(SECTION)` directly. Every other module
// must go through `getExtensionConfig()` / `updateExtensionConfigValue()`.

const CONFIG_BYPASS_ALLOWED_FILES = new Set(
  [
    path.join("src", "config", "extensionConfig.ts"),
    // The Settings panel's GET_ALL handler (handlers/settings/coreSettingsHandler.ts,
    // moved out of SettingsPanel.ts) reads an arbitrary key from SETTING_KEYS at
    // runtime — a dynamic lookup ExtensionConfig's fixed typed shape can't
    // express. A legitimate, narrowly-scoped exception to the "only
    // extensionConfig.ts" rule, not the kind of ad hoc bypass this rule targets.
    path.join(
      "src",
      "editor",
      "handlers",
      "settings",
      "coreSettingsHandler.ts",
    ),
  ].map(relKey),
);

function checkConfigBypass(errors) {
  const configDir = path.join(SRC, "config");
  const editorDir = path.join(SRC, "editor");
  const featuresDir = path.join(SRC, "features");
  const servicesDir = path.join(SRC, "services");

  const candidateFiles = [
    ...walk(configDir),
    ...walk(editorDir),
    ...walk(featuresDir),
    ...walk(servicesDir),
  ];

  for (const file of candidateFiles) {
    const relFile = rel(file);
    if (CONFIG_BYPASS_ALLOWED_FILES.has(relFile)) continue;

    const content = fs.readFileSync(file, "utf8");
    // Only flag vscode.workspace.getConfiguration(...) call sites — this
    // intentionally does NOT scan for the raw "flow.*" string
    // in general, since that same prefix is legitimately used for unrelated
    // APIs (e.g. context.secrets.get("feature.tokenName"),
    // VS Code command IDs) that are not configuration reads.
    if (
      /vscode\.workspace\.getConfiguration\(\s*["']flow\b/.test(content) ||
      /vscode\.workspace\.getConfiguration\(\s*SECTION\b/.test(content)
    ) {
      errors.push({
        rule: "config-bypass",
        file: relFile,
        message:
          "Only src/config/extensionConfig.ts may call vscode.workspace.getConfiguration(SECTION) directly — use getExtensionConfig()/updateExtensionConfigValue() instead.",
      });
    }
  }
}

// ── Rule 9: window-global-allowlist ─────────────────────────────────────────
// Spec 105 (webview-architecture-consolidation) User Story 4: `src/globals.d.ts`'s
// `Window` interface is the single typed location for every custom
// `window.*` global the webview uses (grandfathered-list pattern, matching
// `checkHandlerNaming`). Any `(window as any)`/`(window as unknown as ...)`
// cast accessing a property NOT declared there means either a stray
// untyped access to an already-declared global (fix: read `window.<name>`
// directly, no cast needed) or an undeclared new global (fix: add it to
// `Window` in globals.d.ts with a one-line justification, per the comment
// there, before adding the cast).

function extractDeclaredWindowGlobals() {
  const globalsFile = path.join(SRC, "globals.d.ts");
  const source = fs.readFileSync(globalsFile, "utf8");
  const ifaceStart = source.indexOf("interface Window {");
  if (ifaceStart === -1) {
    throw new Error("interface Window not found in globals.d.ts");
  }
  let depth = 0;
  let ifaceEnd = -1;
  for (let i = ifaceStart; i < source.length; i++) {
    if (source[i] === "{") depth++;
    else if (source[i] === "}") {
      depth--;
      if (depth === 0) {
        ifaceEnd = i;
        break;
      }
    }
  }
  const block = source.slice(ifaceStart, ifaceEnd + 1);
  const names = new Set();
  const propPattern = /^\s*(\w+)\??:/gm;
  let m;
  while ((m = propPattern.exec(block)) !== null) {
    names.add(m[1]);
  }
  return names;
}

function checkWindowGlobalAllowlist(errors) {
  const webviewDir = path.join(SRC, "webview");
  const declared = extractDeclaredWindowGlobals();
  const castPattern =
    /\(window as (?:any|unknown(?:\s+as\s+[^)]*)?)\)\s*\.\s*(\w+)/g;

  for (const file of walk(webviewDir, [".ts", ".tsx"])) {
    const content = fs.readFileSync(file, "utf8");
    let m;
    castPattern.lastIndex = 0;
    while ((m = castPattern.exec(content)) !== null) {
      const name = m[1];
      if (declared.has(name)) continue;
      errors.push({
        rule: "window-global-allowlist",
        file: rel(file),
        message: `Untyped access to window.${name} via a cast — either it's already declared in globals.d.ts's Window interface (drop the cast, read window.${name} directly) or it's a new global that needs a typed declaration + one-line justification added there first.`,
      });
    }
  }
}

// ── Rule 10: settings-registry-parity ───────────────────────────────────────
// Spec 105 (webview-architecture-consolidation): `src/config/settingsRegistry.ts`'s
// `SETTINGS_REGISTRY` is the single source of truth for setting metadata;
// package.json's `contributes.configuration.properties` must be generated
// from it via `npm run generate:settings-schema`, never hand-edited. This
// shells out to that generator's `--check` mode (same parsing logic, kept
// in one place) rather than re-implementing the TS-array extraction here.

function checkSettingsRegistryParity(errors) {
  const { execFileSync } = require("child_process");
  try {
    execFileSync(
      process.execPath,
      [path.join(ROOT, "scripts", "generate-settings-schema.js"), "--check"],
      { stdio: "pipe" },
    );
  } catch (err) {
    errors.push({
      rule: "settings-registry-parity",
      file: path.join("src", "config", "settingsRegistry.ts"),
      message:
        "package.json's contributes.configuration is out of sync with SETTINGS_REGISTRY. " +
        "Run `npm run generate:settings-schema` and commit the result.\n" +
        (err.stdout ? err.stdout.toString().trim() : err.message),
    });
  }
}

// ── Command Palette parity ──────────────────────────────────────────────────
// package.json's generated `flow.editor.*` commands must match
// the "palette" entries of src/shared/editorCommandMeta.ts (ADR 0013).

function checkCommandPaletteParity(errors) {
  const { execFileSync } = require("child_process");
  try {
    execFileSync(
      process.execPath,
      [path.join(ROOT, "scripts", "generate-command-palette.mjs"), "--check"],
      { stdio: "pipe" },
    );
  } catch (err) {
    errors.push({
      rule: "command-palette-parity",
      file: path.join("src", "shared", "editorCommandMeta.ts"),
      message:
        "package.json's generated Command Palette commands are out of sync with editorCommandMeta.ts. " +
        "Run `npm run generate:command-palette` and commit the result.\n" +
        (err.stderr ? err.stderr.toString().trim() : err.message),
    });
  }
}

// ── Rule 11: duplicate-utility-ban ──────────────────────────────────────────
// Spec 105 (webview-architecture-consolidation) User Story 5: `escapeHtml`,
// `escapeXml`, and `debounce` each have exactly one canonical implementation
// now (see the doc comments on those functions for why they were previously
// duplicated across the codebase). Bans re-declaring a same-named function
// anywhere else, so a future contributor reaches for the shared one instead
// of writing a new copy.

const DUPLICATE_UTILITY_BAN = {
  escapeHtml: [
    path.join("src", "webview", "utils", "escapeHtml.ts"),
    path.join(
      "src",
      "features",
      "documentSerializer",
      "renderers",
      "markUtils.ts",
    ),
  ],
  escapeXml: [
    path.join(
      "src",
      "features",
      "documentSerializer",
      "renderers",
      "markUtils.ts",
    ),
  ],
  debounce: [path.join("src", "webview", "utils", "debounce.ts")],
};

function checkDuplicateUtilityBan(errors) {
  for (const [name, allowedFiles] of Object.entries(DUPLICATE_UTILITY_BAN)) {
    const pattern = new RegExp(
      `\\bfunction\\s+${name}\\s*\\(|\\bconst\\s+${name}\\s*=\\s*\\(`,
    );
    for (const file of walk(SRC, [".ts", ".tsx"])) {
      const relFile = rel(file);
      if (allowedFiles.map(relKey).includes(relFile)) continue;
      const content = fs.readFileSync(file, "utf8");
      if (pattern.test(content)) {
        errors.push({
          rule: "duplicate-utility-ban",
          file: relFile,
          message: `Re-declares "${name}" instead of importing the canonical implementation from ${allowedFiles.join(" or ")}.`,
        });
      }
    }
  }
}

// ── Rule 15: webview-html-shell (spec 177) ───────────────────────────────
// Host modules build webview pages through src/editor/webviewShell.ts; only
// that module spells a Content-Security-Policy tag or defines a nonce generator.

const WEBVIEW_SHELL_FILE = "src/editor/webviewShell.ts";

function checkWebviewHtmlShell(errors) {
  const localNonceRe =
    /\bfunction\s+getNonce\s*\(|\b(?:const|let|var)\s+getNonce\s*=/;
  for (const file of prodSourceFiles(SRC)) {
    const relFile = relPosix(file);
    if (relFile === WEBVIEW_SHELL_FILE) continue;
    const content = fs.readFileSync(file, "utf8");
    const hasCspLiteral = content.includes("Content-Security-Policy");
    if (!hasCspLiteral && !localNonceRe.test(content)) continue;
    errors.push({
      rule: "webview-html-shell",
      file: relFile,
      message: hasCspLiteral
        ? "build webview pages with webviewHtml/webviewCspMeta from src/editor/webviewShell.ts instead of writing a Content-Security-Policy tag directly."
        : "use getNonce() from src/editor/webviewShell.ts instead of defining a local nonce generator.",
    });
  }
}

// ── Rules 18-19: webview panel/init assembly guardrails (spec 196) ─────────
// Panel options/registration belong to openFlowPanel/attachFlowPanel in
// flowPanel.ts; the dist-asset + escaped init script belong to webviewHtml in
// webviewShell.ts. Every surface calls those helpers instead of copying them.
const WEBVIEW_PANEL_HELPER_FILE = "src/editor/flowPanel.ts";
const WEBVIEW_INIT_SHELL_FILE = "src/editor/webviewShell.ts";
const RAW_CREATE_PANEL_RE =
  /\bcreateWebviewPanel\b\s*\(|\[\s*["']createWebviewPanel["']\s*\]\s*\(/;
const RAW_INIT_ASSIGN_RE =
  /window(?:\.FLOW_[A-Z0-9_]+_INIT|\[\s*["']FLOW_[A-Z0-9_]+_INIT["']\s*\])\s*=/;

function stripCommentsForScan(source) {
  return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
}

function checkRawCreateWebviewPanel(errors) {
  for (const file of prodSourceFiles(SRC)) {
    const relFile = relPosix(file);
    if (relFile === WEBVIEW_PANEL_HELPER_FILE) continue;
    const content = stripCommentsForScan(fs.readFileSync(file, "utf8"));
    if (!RAW_CREATE_PANEL_RE.test(content)) continue;
    errors.push({
      rule: "raw-create-webview-panel",
      file: relFile,
      message:
        "open Flow webview panels through openFlowPanel/attachFlowPanel in src/editor/flowPanel.ts instead of calling createWebviewPanel directly.",
    });
  }
}

function checkRawInitInjection(errors) {
  for (const file of prodSourceFiles(SRC)) {
    const relFile = relPosix(file);
    if (relFile === WEBVIEW_INIT_SHELL_FILE) continue;
    const content = stripCommentsForScan(fs.readFileSync(file, "utf8"));
    if (!RAW_INIT_ASSIGN_RE.test(content)) continue;
    errors.push({
      rule: "raw-init-injection",
      file: relFile,
      message:
        "inject panel init data through webviewHtml({ init }) in src/editor/webviewShell.ts instead of assigning window.FLOW_*_INIT directly.",
    });
  }
}

// ── Rule 16: diagram-cli-seam ──────────────────────────────────────────────
// Diagram CLI rendering lives in src/core/graph/diagramCli.ts (registry
// descriptors + captureProcess/runProcess); no other production file invokes
// a registered diagram CLI directly. Command names come from the registry.

const DIAGRAM_CLI_SEAM_FILE = "src/core/graph/diagramCli.ts";

function diagramCliCommandNames() {
  const registryFile = path.join(ROOT, "src", "shared", "diagramFormats.json");
  try {
    const data = JSON.parse(fs.readFileSync(registryFile, "utf8"));
    const names = new Set();
    for (const format of data.formats || []) {
      for (const candidate of (format.cli && format.cli.commandCandidates) ||
        []) {
        names.add(candidate);
        const base = path.basename(candidate);
        names.add(base);
        names.add(path.basename(candidate, path.extname(candidate)));
      }
    }
    if (names.size > 0) return [...names];
  } catch {
    // Fixture trees have no registry; fall back to the original descriptors.
  }
  return ["mmdc", "draw.io", "drawio"];
}

const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function checkDiagramCliSeam(errors) {
  const commandPattern = diagramCliCommandNames().map(escapeRegExp).join("|");
  const invocationRe = new RegExp(
    `\\b(?:spawn|spawnSync|exec|execSync|execFile|execFileSync|runProcess|captureProcess|captureStdout)\\s*\\(\\s*["'\`](?:${commandPattern})["'\`]`,
  );
  for (const file of prodSourceFiles(SRC)) {
    const relFile = relPosix(file);
    if (relFile === DIAGRAM_CLI_SEAM_FILE) continue;
    const content = fs.readFileSync(file, "utf8");
    if (!invocationRe.test(content)) continue;
    errors.push({
      rule: "diagram-cli-seam",
      file: relFile,
      message:
        "run diagram CLIs through src/core/graph/diagramCli.ts (registry descriptors + captureProcess/runProcess) instead of spawning a registered diagram CLI directly.",
    });
  }
}

// ── Rule 13: container-format-agnostic ────────────────────────────────────
// Spec 108 (external-container-persistence-lazy-loading) hardening: the
// shared LinkedContentNode.ts NodeView hosts every ContentRenderer (bpmn,
// gantt, drawing, spreadsheet, and future formats like Include Page —
// spec 109) and must never special-case one of them by name. All
// format-specific behavior belongs on ContentRenderer (contentRenderers/
// types.ts) — label, liveRegionSelector, buildDraftPayload, derivedPreview —
// not a `format === "..."` check, a direct import of a per-format helper
// module, or a renderer-private DOM marker leaking into the shared file.

function checkContainerFormatAgnostic(errors) {
  const containerFile = path.join(
    SRC,
    "webview",
    "extensions",
    "LinkedContentNode.ts",
  );
  if (!fs.existsSync(containerFile)) return;
  const content = fs.readFileSync(containerFile, "utf8");

  // 1. Collect every registered renderer's `format:` literal from
  //    contentRenderers/*.ts (excludes index.ts/types.ts).
  const renderersDir = path.join(
    SRC,
    "webview",
    "extensions",
    "contentRenderers",
  );
  const knownFormats = new Set();
  for (const file of walk(renderersDir)) {
    if (["index.ts", "types.ts"].includes(path.basename(file))) continue;
    const src = fs.readFileSync(file, "utf8");
    const m = src.match(/format:\s*["'](\w+)["']/);
    if (m) knownFormats.add(m[1]);
  }

  // 2. Ban `format === "<name>"` / `"<name>" === format` for any known format.
  for (const name of knownFormats) {
    const re = new RegExp(
      `format\\s*===\\s*["']${name}["']|["']${name}["']\\s*===\\s*format`,
    );
    if (re.test(content)) {
      errors.push({
        rule: "container-format-agnostic",
        file: rel(containerFile),
        message: `LinkedContentNode.ts hardcodes format === "${name}" — express this as a ContentRenderer capability (contentRenderers/types.ts) instead of a name check in the shared container.`,
      });
    }
  }

  // 3. Ban importing any per-format helper module directly into the
  //    container — format logic must go through contentRendererRegistry,
  //    not a direct import of a single format's helper module.
  const bannedImports = ["./bpmn", "./gantt", "./excalidraw"];
  for (const imp of readImports(containerFile)) {
    if (bannedImports.includes(imp)) {
      errors.push({
        rule: "container-format-agnostic",
        file: rel(containerFile),
        message: `LinkedContentNode.ts imports "${imp}" directly — format-specific helpers must be wrapped by a ContentRenderer (contentRenderers/*.ts), not imported into the shared container.`,
      });
    }
  }

  // 4. Ban the literal renderer-private DOM marker itself (not prose
  //    mentioning the renderer by name in a comment — this checks for the
  //    actual hardcoded selector string, e.g. "data-ironcalc-embed").
  const privateMarkers = [
    {
      marker: "data-ironcalc-embed",
      owner: "spreadsheetRenderer.ts / ironCalcEmbed.tsx",
    },
  ];
  for (const { marker, owner } of privateMarkers) {
    if (content.includes(marker)) {
      errors.push({
        rule: "container-format-agnostic",
        file: rel(containerFile),
        message: `LinkedContentNode.ts references "${marker}", a renderer-private DOM marker owned by ${owner} — use ContentRenderer.liveRegionSelector instead of hardcoding it in the shared container.`,
      });
    }
  }
}

// ── Rule 14: modal-backdrop-no-close ────────────────────────────────────────
// harness/docs/DESIGN.md § 7 (Dialogs): a darkened-backdrop overlay must
// never close/hide itself on a backdrop click — only Escape or an explicit
// Cancel/Close/✕ button may dismiss it (see core/dialogSystem.ts's `.overlay`
// and its regression test — this was a deliberate fix, not an oversight: users
// were losing in-progress input to stray clicks outside the dialog box).
// Heuristic, so it's a warning: flags any webview file that references
// "overlay" and contains a `target === <el>` backdrop-click check followed
// shortly by a close/hide call.
function checkModalBackdropNoClose(warnings) {
  const SRC_WEBVIEW = path.join(SRC, "webview");
  const CANONICAL = path.join("src", "webview", "core", "dialogSystem.ts");
  const TARGET_CHECK_RE = /target\s*===\s*[A-Za-z_$][\w$]*\s*\)/g;
  const CLOSE_LIKE_RE = /\b(close|hide)\w*\s*\(/i;

  for (const file of walk(SRC_WEBVIEW, [".ts", ".tsx"])) {
    const relFile = rel(file);
    if (relFile === relKey(CANONICAL)) continue; // documents + tests the correct no-op
    const content = fs.readFileSync(file, "utf8");
    if (!/overlay/i.test(content)) continue;

    let m;
    while ((m = TARGET_CHECK_RE.exec(content)) !== null) {
      const window_ = content.slice(m.index, m.index + 200);
      if (CLOSE_LIKE_RE.test(window_)) {
        warnings.push({
          rule: "modal-backdrop-no-close",
          file: relFile,
          message:
            'Backdrop click appears to close/hide an overlay (matches "target === ... ) ... close/hide(") — DialogSystem\'s `.overlay` intentionally never closes on backdrop click (see core/dialogSystem.ts + its regression test, and harness/docs/DESIGN.md § 7 (Dialogs)). Use Escape or an explicit Cancel/Close button instead.',
        });
        break; // one warning per file is enough
      }
    }
  }
}

// ── Layering guardrails (refactor phase 2) ────────────────────────────────
//
// Import-graph rules built on harness/lib/importGraph.js (which, unlike
// readImports(), sees `export … from` re-exports and dynamic import()).
// Rules that still have pre-existing violations read a ratchet baseline from
// harness/checks/baselines/architecture-baseline.json: listed edges are tolerated, any new
// edge fails, and a listed edge that no longer exists also fails ("stale
// baseline entry") so the baseline can only shrink. See

const BASELINE_PATH = path.join(
  ROOT,
  "harness",
  "checks",
  "baselines",
  "architecture-baseline.json",
);
const BASELINE = fs.existsSync(BASELINE_PATH)
  ? JSON.parse(fs.readFileSync(BASELINE_PATH, "utf8"))
  : {};

const relPosix = (p) => rel(p).split(path.sep).join("/");

/** All production source files under `dir` (tests and mocks excluded). */
function prodSourceFiles(dir) {
  return walk(dir, [".ts", ".tsx"]).filter((f) => {
    const r = relPosix(f);
    return (
      !r.includes("/__tests__/") &&
      !r.includes("/__mocks__/") &&
      !/\.(test|spec)\.tsx?$/.test(r) &&
      !r.endsWith(".d.ts")
    );
  });
}

/**
 * Report `edges` ("from -> to" strings) for `rule`, tolerating the ones in
 * the baseline and flagging baseline entries that no longer occur.
 */
function reportWithBaseline(errors, rule, edges, explain) {
  const allowed = new Set(BASELINE[rule] ?? []);
  const seen = new Set();
  for (const edge of edges) {
    seen.add(edge);
    if (allowed.has(edge)) continue;
    errors.push({
      rule,
      file: edge.split(" -> ")[0],
      message: `${edge} — ${explain}`,
    });
  }
  for (const edge of allowed) {
    if (!seen.has(edge)) {
      errors.push({
        rule,
        file: relPosix(BASELINE_PATH),
        message: `stale baseline entry "${edge}" no longer occurs — remove it from harness/checks/baselines/architecture-baseline.json (the baseline only shrinks).`,
      });
    }
  }
}

/** Webview feature id of a file under src/webview/features, or null. */
function webviewFeatureId(file) {
  const r = relPosix(file);
  const prefix = "src/webview/features/";
  if (!r.startsWith(prefix)) return null;
  const rest = r.slice(prefix.length).split("/");
  return rest.length > 1 ? rest[0] : rest[0].replace(/\.[^.]+$/, "");
}

// G1 — a webview feature (flat file or folder) must not import another
// feature. Rule 6 above only covers files inside feature folders; most
// features are flat files. features/index.ts is the registration glue.
function checkWebviewFeatureCrossImport(errors) {
  const edges = [];
  for (const file of prodSourceFiles(path.join(SRC, "webview", "features"))) {
    const from = webviewFeatureId(file);
    if (from === "index") continue;
    for (const imp of resolvedImports(file)) {
      const to = webviewFeatureId(imp.target);
      if (to && to !== from && to !== "index") {
        edges.push(`${relPosix(file)} -> ${relPosix(imp.target)}`);
      }
    }
  }
  reportWithBaseline(
    errors,
    "webview-feature-cross-import",
    edges,
    "webview features must not import each other; route through src/webview/core/ or src/shared/.",
  );
}

// G2 — webview core/utils are infrastructure: they must not import features,
// extensions, components, chrome or the toolbar. editorExtensions.ts is the
// composition root that assembles the extension list, so it is exempt.
function checkWebviewCoreInversion(errors) {
  const LOWER = ["src/webview/core/", "src/webview/utils/"];
  const UPPER = [
    "src/webview/features/",
    "src/webview/extensions/",
    "src/webview/components/",
    "src/webview/chrome/",
    "src/webview/BubbleMenuView.ts",
  ];
  const COMPOSITION_ROOT = "src/webview/core/editorExtensions.ts";
  const edges = [];
  for (const file of prodSourceFiles(path.join(SRC, "webview"))) {
    const r = relPosix(file);
    if (r === COMPOSITION_ROOT || !LOWER.some((p) => r.startsWith(p))) continue;
    for (const imp of resolvedImports(file)) {
      const t = relPosix(imp.target);
      if (UPPER.some((p) => t.startsWith(p))) edges.push(`${r} -> ${t}`);
    }
  }
  reportWithBaseline(
    errors,
    "webview-core-inversion",
    edges,
    "webview core/utils must not depend on features or UI; invert via a registry (featureRegistry, extensionEventBus).",
  );
}

// G3 — host layering, strict: features must not import message handlers,
// and services/core/config must not import features, the editor layer or
// the webview. Type-only imports count — they still couple the layers.
function checkLayerInversion(errors) {
  const RULES = [
    { from: "src/features/", banned: ["src/editor/handlers/"] },
    {
      from: "src/services/",
      banned: ["src/features/", "src/editor/", "src/webview/"],
    },
    {
      from: "src/core/",
      banned: ["src/features/", "src/editor/", "src/webview/"],
    },
    {
      from: "src/config/",
      banned: ["src/features/", "src/editor/", "src/webview/"],
    },
  ];
  for (const file of prodSourceFiles(SRC)) {
    const r = relPosix(file);
    const ruleSet = RULES.find((x) => r.startsWith(x.from));
    if (!ruleSet) continue;
    for (const imp of resolvedImports(file)) {
      const t = relPosix(imp.target);
      const hit = ruleSet.banned.find((b) => t.startsWith(b));
      if (hit) {
        errors.push({
          rule: "layer-inversion",
          file: r,
          message: `${r} -> ${t} — ${ruleSet.from} must not import ${hit}. Move the shared code down a layer (core/, services/ or shared/).`,
        });
      }
    }
  }
}

// G5 — files inside a feature must import its leaf modules, not its own
// index.ts barrel (that is how FlowFeature.ts <-> flow/index.ts cycled).
function checkFeatureBarrelSelfImport(errors) {
  const FEATURE_ROOTS = ["src/features/", "src/webview/features/"];
  for (const file of prodSourceFiles(SRC)) {
    const r = relPosix(file);
    const featureRoot = FEATURE_ROOTS.find((p) => r.startsWith(p));
    if (!featureRoot) continue;
    const parts = r.slice(featureRoot.length).split("/");
    if (parts.length < 2) continue; // flat file, not inside a feature folder
    const barrelPrefix = `${featureRoot}${parts[0]}/index.`;
    for (const imp of resolvedImports(file)) {
      const t = relPosix(imp.target);
      if (t.startsWith(barrelPrefix) && t !== r) {
        errors.push({
          rule: "feature-barrel-self-import",
          file: r,
          message: `${r} imports its own feature barrel ${t} — import the leaf module instead (barrel self-imports create cycles).`,
        });
      }
    }
  }
}

// G6 — src/core/graph/ is the knowledge-graph query core shared by the host
// and the standalone MCP server (ADR 0003). It may import only itself,
// src/shared/ and packages — never vscode (not even type-only) or host code.
function checkCoreGraphBoundary(errors) {
  const graphDir = path.join(SRC, "core", "graph");
  if (!fs.existsSync(graphDir)) return;
  for (const file of prodSourceFiles(graphDir)) {
    const r = relPosix(file);
    for (const imp of parseImports(file)) {
      if (imp.spec === "vscode" || imp.spec.startsWith("vscode/")) {
        errors.push({
          rule: "core-graph-boundary",
          file: r,
          message: `${r} imports 'vscode' — the shared vault engine must stay vscode-free.`,
        });
      }
    }
    for (const imp of resolvedImports(file)) {
      const t = relPosix(imp.target);
      if (!t.startsWith("src/core/graph/") && !t.startsWith("src/shared/")) {
        errors.push({
          rule: "core-graph-boundary",
          file: r,
          message: `${r} -> ${t} — the graph core may import only src/core/graph/ and src/shared/.`,
        });
      }
    }
  }
}

// G7 — src/cli/ is the Node process adapter over the shared vault engine
// (ADR 0022): vscode-free, and it imports only its own files, src/core/graph/
// and src/shared/ so the engine stays the single behavior owner.
function checkCliBoundary(errors) {
  const cliDir = path.join(SRC, "cli");
  if (!fs.existsSync(cliDir)) return;
  for (const file of prodSourceFiles(cliDir)) {
    const r = relPosix(file);
    for (const imp of parseImports(file)) {
      if (imp.spec === "vscode" || imp.spec.startsWith("vscode/")) {
        errors.push({
          rule: "cli-boundary",
          file: r,
          message: `${r} imports 'vscode' — the CLI adapter must stay vscode-free.`,
        });
      }
    }
    for (const imp of resolvedImports(file)) {
      const t = relPosix(imp.target);
      if (
        !t.startsWith("src/cli/") &&
        !t.startsWith("src/core/graph/") &&
        !t.startsWith("src/shared/")
      ) {
        errors.push({
          rule: "cli-boundary",
          file: r,
          message: `${r} -> ${t} — the CLI adapter may import only src/cli/, src/core/graph/ and src/shared/.`,
        });
      }
    }
  }
}

// B2 — host code logs through core/logger.ts, not console.*. Existing calls
// are baselined per file as a count; a count may only fall.
const CONSOLE_CALL_RE = /console\.(log|warn|error|info|debug)\(/g;

function countConsoleCalls(file, re) {
  let count = 0;
  for (const line of fs.readFileSync(file, "utf8").split("\n")) {
    const t = line.trim();
    if (t.startsWith("//") || t.startsWith("*") || t.startsWith("/*")) {
      continue;
    }
    count += (line.match(re) ?? []).length;
  }
  return count;
}

function checkHostConsole(errors) {
  for (const file of prodSourceFiles(SRC)) {
    const r = relPosix(file);
    if (r.startsWith("src/webview/")) {
      continue;
    }
    const count = countConsoleCalls(file, CONSOLE_CALL_RE);
    if (count > 0) {
      errors.push({
        rule: "host-console",
        file: r,
        message: `${r} has ${count} console.* call(s) — use logInfo/logWarn/logError from src/core/logger.ts.`,
      });
    }
  }
}

// B3 — webview events go through extensionEventBus.ts so every name and
// payload is typed. The graph panel's Lit components keep DOM events.
const CUSTOM_EVENT_LITERAL_RE =
  /new\s+CustomEvent\s*(?:<[^()]*>)?\s*\(\s*["'`]/;

function checkWebviewCustomEventLiteral(errors) {
  for (const file of prodSourceFiles(path.join(SRC, "webview"))) {
    const r = relPosix(file);
    if (
      r === "src/webview/core/extensionEventBus.ts" ||
      r.startsWith("src/webview/graph-panel/")
    ) {
      continue;
    }
    const code = fs
      .readFileSync(file, "utf8")
      .split("\n")
      .filter((l) => {
        const t = l.trim();
        return !(t.startsWith("//") || t.startsWith("*") || t.startsWith("/*"));
      })
      .join("\n");
    if (CUSTOM_EVENT_LITERAL_RE.test(code)) {
      errors.push({
        rule: "webview-custom-event-literal",
        file: r,
        message: `${r} dispatches a CustomEvent with a string-literal name — add it to ExtensionEventMap and use emitExtensionEvent/onExtensionEvent (src/webview/core/extensionEventBus.ts).`,
      });
    }
  }
}

// B8 — webview core and extensions sit below features; they must not import
// them. Unlike webview-core-inversion this has no composition-root exemption.
function checkWebviewLowerImportsFeature(errors) {
  const LOWER = ["src/webview/core/", "src/webview/extensions/"];
  const edges = [];
  for (const file of prodSourceFiles(path.join(SRC, "webview"))) {
    const r = relPosix(file);
    if (!LOWER.some((p) => r.startsWith(p))) continue;
    for (const imp of resolvedImports(file)) {
      const t = relPosix(imp.target);
      if (t.startsWith("src/webview/features/")) edges.push(`${r} -> ${t}`);
    }
  }
  reportWithBaseline(
    errors,
    "webview-lower-layer-imports-feature",
    edges,
    "webview core/extensions must not depend on features; route through a core/ interface or extensionEventBus.",
  );
}

// F2 — a literal key passed to affectsConfiguration() must be a declared
// setting (package.json is generated from SETTINGS_REGISTRY and parity-checked),
// otherwise a renamed or mistyped key silently stops reacting to changes.
function checkAffectsConfigurationKeys(errors) {
  const pkgPath = path.join(ROOT, "package.json");
  const configPath = path.join(SRC, "config", "extensionConfig.ts");
  if (!fs.existsSync(pkgPath) || !fs.existsSync(configPath)) return;

  const section = /SECTION\s*=\s*"([^"]+)"/.exec(
    fs.readFileSync(configPath, "utf8"),
  )?.[1];
  if (!section) return;

  const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
  const blocks = [].concat(pkg.contributes?.configuration ?? []);
  const declared = blocks.flatMap((b) => Object.keys(b.properties ?? {}));
  const isDeclared = (key) =>
    declared.some((d) => d === key || d.startsWith(`${key}.`));

  const callRe = /affectsConfiguration\(\s*(["'`])([^"'`]+)\1/g;
  for (const file of prodSourceFiles(SRC)) {
    const content = fs.readFileSync(file, "utf8");
    let m;
    while ((m = callRe.exec(content)) !== null) {
      const key = m[2].split("${SECTION}").join(section);
      if (key.includes("${") || isDeclared(key)) continue;
      errors.push({
        rule: "affects-configuration-key",
        file: relPosix(file),
        message: `affectsConfiguration("${m[2]}") names no declared setting — fix the key or add it to SETTINGS_REGISTRY.`,
      });
    }
  }
}

// F1 — `innerHTML =` with a `${…}` interpolation must escape every value
// (ADR 0006). Safe interpolations: `escapeHtml(...)` as the whole expression,
// and bare integer literals (cannot carry markup). Everything else is a
// violation; existing sites are baselined per file as a shrink-only count.
function skipQuoted(src, i) {
  const q = src[i];
  i++;
  while (i < src.length && src[i] !== q) {
    i += src[i] === "\\" ? 2 : 1;
  }
  return i + 1;
}

// Returns the index after the closing backtick; pushes top-level `${}` bodies.
function scanTemplate(src, i, exprs) {
  i++;
  while (i < src.length) {
    const c = src[i];
    if (c === "\\") {
      i += 2;
    } else if (c === "`") {
      return i + 1;
    } else if (c === "$" && src[i + 1] === "{") {
      const start = i + 2;
      let j = start;
      let depth = 0;
      while (j < src.length) {
        const d = src[j];
        if (d === '"' || d === "'") {
          j = skipQuoted(src, j);
          continue;
        }
        if (d === "`") {
          j = scanTemplate(src, j, []);
          continue;
        }
        if (d === "{") {
          depth++;
        } else if (d === "}") {
          if (depth === 0) break;
          depth--;
        }
        j++;
      }
      exprs.push(src.slice(start, j));
      i = j + 1;
    } else {
      i++;
    }
  }
  return i;
}

function isSafeInterpolation(expr) {
  const t = expr.trim();
  if (/^\d+$/.test(t)) return true;
  if (!t.startsWith("escapeHtml(")) return false;
  let depth = 0;
  for (let i = "escapeHtml".length; i < t.length; i++) {
    const c = t[i];
    if (c === '"' || c === "'") {
      i = skipQuoted(t, i) - 1;
    } else if (c === "(") {
      depth++;
    } else if (c === ")") {
      depth--;
      if (depth === 0) return i === t.length - 1;
    }
  }
  return false;
}

function countUnsafeInnerHtml(src) {
  const assignRe = /\.innerHTML\s*\+?=(?!=)/g;
  let count = 0;
  let m;
  while ((m = assignRe.exec(src)) !== null) {
    const lineStart = src.lastIndexOf("\n", m.index) + 1;
    const lead = src.slice(lineStart, m.index).trim();
    if (lead.startsWith("//") || lead.startsWith("*")) continue;

    const exprs = [];
    let i = m.index + m[0].length;
    let depth = 0;
    while (i < src.length) {
      const c = src[i];
      if (c === '"' || c === "'") {
        i = skipQuoted(src, i);
        continue;
      }
      if (c === "`") {
        i = scanTemplate(src, i, exprs);
        continue;
      }
      if (c === "(" || c === "[" || c === "{") {
        depth++;
      } else if (c === ")" || c === "]" || c === "}") {
        if (depth === 0) break;
        depth--;
      } else if (c === ";" && depth === 0) {
        break;
      }
      i++;
    }
    if (exprs.some((e) => !isSafeInterpolation(e))) count++;
  }
  return count;
}

function checkInnerHtmlUnescaped(errors) {
  const rule = "innerhtml-unescaped";
  for (const file of prodSourceFiles(path.join(SRC, "webview"))) {
    const count = countUnsafeInnerHtml(fs.readFileSync(file, "utf8"));
    if (count === 0) continue;
    const r = relPosix(file);
    errors.push({
      rule,
      file: r,
      message: `${r} has ${count} innerHTML assignment(s) with unescaped interpolation — wrap each \${…} in escapeHtml() (ADR 0006).`,
    });
  }
}

// ── Spec 145 ratchets (ADR 0012) ──────────────────────────────────────────
//
// Prose-only invariants made mechanical. Every rule with existing debt is
// shrink-only: the baseline lists today's files (or per-file counts), a new
// violation or a rising count fails, and an entry that no longer holds
// fails as stale, so the baseline can only fall. Counting lives in
// harness/lib/ratchetCounts.js so a baseline is regenerated the same way.

const ratchet = require("../lib/ratchetCounts");

/**
 * Per-file counts against a `Record<file, count>` baseline: a count above
 * its entry fails, a count below it (or a file that no longer has any) is a
 * stale entry. `counts` holds only files with a non-zero count.
 */
function reportCountsWithBaseline(errors, rule, counts, explain) {
  const allowed = BASELINE[rule] ?? {};
  for (const [file, count] of counts) {
    const limit = allowed[file] ?? 0;
    if (count > limit) {
      errors.push({
        rule,
        file,
        message: `${file} has ${count}, baseline allows ${limit} — ${explain}`,
      });
    } else if (count < limit) {
      errors.push({
        rule,
        file: relPosix(BASELINE_PATH),
        message: `stale baseline entry "${file}": ${limit} but only ${count} remain — lower it in harness/checks/baselines/architecture-baseline.json (the baseline only shrinks).`,
      });
    }
  }
  for (const file of Object.keys(allowed)) {
    if (!counts.has(file)) {
      errors.push({
        rule,
        file: relPosix(BASELINE_PATH),
        message: `stale baseline entry "${file}" no longer occurs — remove it from harness/checks/baselines/architecture-baseline.json (the baseline only shrinks).`,
      });
    }
  }
}

/** Non-zero `count(source)` per production file under src/, minus `exempt`. */
function countPerFile(count, exempt = new Set()) {
  const counts = new Map();
  for (const file of prodSourceFiles(SRC)) {
    const r = relPosix(file);
    if (exempt.has(r)) continue;
    const n = count(fs.readFileSync(file, "utf8"));
    if (n > 0) counts.set(r, n);
  }
  return counts;
}

// The typed helpers are the only places that may call postMessage raw.
const TYPED_SEND_HELPERS = new Set([
  "src/shared/messageTypes.ts", // postTypedMessage (webview -> host)
  "src/core/postToWebview.ts", // postToWebview (host -> webview)
  "src/shared/htmlOutlinePreview.ts", // postToPreview + preview bridge: outline panel <-> its iframe (ADR 0014)
  "src/shared/htmlOutlinePreviewEdit.ts", // slide-typing bridge, same iframe channel (spec 163)
  "src/services/semanticIndex.ts", // worker_threads client for dist/semantic-worker.js, not a webview (spec 165)
  "src/services/semanticIndexWorker.ts", // worker_threads entry, replies to its host client (spec 165)
]);

function checkRawPostMessage(errors) {
  reportCountsWithBaseline(
    errors,
    "raw-post-message",
    countPerFile(ratchet.countRawPostMessages, TYPED_SEND_HELPERS),
    "raw .postMessage( call(s). Send with postTypedMessage (webview) or postToWebview (host), typed in src/shared/messageTypes.ts.",
  );
}

function checkLiteralMessageType(errors) {
  for (const [file, count] of countPerFile(
    ratchet.countLiteralMessageTypes,
    TYPED_SEND_HELPERS,
  )) {
    errors.push({
      rule: "literal-message-type",
      file,
      message: `${file} has ${count} message object(s) with a string-literal \`type: "…"\`. Use a MessageType member and its typed payload.`,
    });
  }
}

// Host toasts go through src/features/notifications.ts (which re-exports
// src/core/notifications.ts so services can use it without inverting layers).
const SHOW_MESSAGE_ALLOWED = new Set([
  "src/features/notifications.ts",
  "src/core/notifications.ts",
]);

function checkShowMessage(errors) {
  const files = [
    ...countPerFile(ratchet.countShowMessages, SHOW_MESSAGE_ALLOWED).keys(),
  ];
  reportWithBaseline(
    errors,
    "show-message",
    files,
    "calls vscode.window.show*Message directly — use the helpers in src/features/notifications.ts.",
  );
}

// The logger's "Flow" channel, plus the ADR 0010 streamed-subprocess channels.
const OUTPUT_CHANNEL_ALLOWED = new Set([
  "src/core/logger.ts",
  "src/features/plugins/pluginOutput.ts",
]);

function checkOutputChannel(errors) {
  for (const [file] of countPerFile(
    ratchet.countOutputChannels,
    OUTPUT_CHANNEL_ALLOWED,
  )) {
    errors.push({
      rule: "output-channel",
      file,
      message: `${file} creates an output channel — log through logInfo/logWarn/logError in src/core/logger.ts (streamed subprocess output only per ADR 0010).`,
    });
  }
}

// User-triggered long-running operations run through
// startLongRunningOperation (src/core/longRunningOperation.ts), which owns the
// status bar, output log and terminal toast (Open Output on failure).
const LONG_RUNNING_SPINNER_ALLOWED = new Set(["src/core/statusBarProgress.ts"]);
// Blocking/cancellable prompts that keep VS Code's own notification progress:
// graph rebuild/scan (DESIGN.md § 8.1 exception), cancellable rename cascade
// (spec 089 FR-005), and Flow Home's Setup view progress (with the operation
// status bar alongside it).
const WITH_PROGRESS_EXCEPTIONS = new Set([
  "src/features/flow/commands.ts",
  "src/features/flow/linkGuardian/renameGuard.ts",
  "src/features/plugins/index.ts",
]);
const LONG_RUNNING_ENTRY_POINTS = [
  "src/features/documentExport.ts",
  "src/features/gitSync/gitSyncService.ts",
  "src/features/plugins/commandDispatcher.ts",
  "src/features/plugins/index.ts",
];

function checkLongRunningOperation(errors) {
  for (const file of prodSourceFiles(SRC)) {
    const r = relPosix(file);
    if (r.startsWith("src/webview/") || r.startsWith("src/shared/")) continue;
    const src = fs.readFileSync(file, "utf8");
    if (
      !LONG_RUNNING_SPINNER_ALLOWED.has(r) &&
      /setStatusBarMessage\s*\([\s\S]{0,160}?\$\(sync~spin\)/.test(src)
    ) {
      errors.push({
        rule: "long-running-operation",
        file: r,
        message: `${r} sets a raw spinner status message — use startLongRunningOperation (src/core/longRunningOperation.ts).`,
      });
    }
    if (!WITH_PROGRESS_EXCEPTIONS.has(r) && /\bwithProgress\s*\(/.test(src)) {
      errors.push({
        rule: "long-running-operation",
        file: r,
        message: `${r} uses withProgress directly — use startLongRunningOperation (src/core/longRunningOperation.ts) for the status bar, output log and terminal toast.`,
      });
    }
  }
  for (const file of LONG_RUNNING_ENTRY_POINTS) {
    const full = path.join(ROOT, file);
    if (!fs.existsSync(full)) continue;
    const src = fs.readFileSync(full, "utf8");
    if (!/\bstartLongRunningOperation\s*\(/.test(src)) {
      errors.push({
        rule: "long-running-operation",
        file,
        message: `${file} is a long-running entry point and must use startLongRunningOperation (src/core/longRunningOperation.ts).`,
      });
    }
  }
}

// Scratch and debug specs must never be committed (zz-* files, *debug*.spec.*).
const DEBUG_SPEC_RE = /^zz-|debug[^/]*\.spec\.[cm]?[jt]sx?$/i;

function checkDebugSpec(errors) {
  const { spawnSync } = require("child_process");
  const res = spawnSync("git", ["ls-files", "-z"], {
    cwd: ROOT,
    encoding: "utf8",
  });
  if (res.status !== 0) return; // not a git checkout: nothing is tracked
  for (const file of res.stdout.split("\0").filter(Boolean)) {
    if (DEBUG_SPEC_RE.test(path.posix.basename(file))) {
      errors.push({
        rule: "debug-spec",
        file,
        message: `${file} is a scratch/debug file (zz-* or *debug*.spec.*) — delete it or give it a real spec name.`,
      });
    }
  }
}

// ESLint holds new code to max-lines, no-console (webview), no-explicit-any
// and the child_process import ban; eslint.config.js exempts the files
// listed under these "eslint:*" keys. This rule keeps those lists honest:
// an entry that no longer needs its exemption is stale, and the counted
// exemptions may not grow.
const LINE_LIMIT = 800;

function checkEslintBaseline(errors) {
  const stale = (key, file, why) =>
    errors.push({
      rule: "eslint-baseline",
      file: relPosix(BASELINE_PATH),
      message: `stale baseline entry "${file}" under "${key}": ${why} — update harness/checks/baselines/architecture-baseline.json (the baseline only shrinks).`,
    });
  const source = (file) => {
    const full = path.join(ROOT, file);
    return fs.existsSync(full) ? fs.readFileSync(full, "utf8") : null;
  };

  const lines = BASELINE["eslint:max-lines"] ?? {};
  for (const [file, limit] of Object.entries(lines)) {
    const src = source(file);
    if (src === null) {
      stale("eslint:max-lines", file, "the file no longer exists");
      continue;
    }
    const n = ratchet.eslintLineCount(src);
    if (n <= LINE_LIMIT) {
      stale("eslint:max-lines", file, `${n} lines is within ${LINE_LIMIT}`);
    } else if (n < limit) {
      stale("eslint:max-lines", file, `${limit} recorded, ${n} now`);
    }
  }

  const counted = [
    ["eslint:no-console", ratchet.countConsoleCalls, "console.* call(s)"],
    ["eslint:no-explicit-any", ratchet.countExplicitAny, "explicit any(s)"],
  ];
  for (const [key, count, what] of counted) {
    for (const [file, limit] of Object.entries(BASELINE[key] ?? {})) {
      const src = source(file);
      const n = src === null ? 0 : count(src, file);
      if (n > limit) {
        errors.push({
          rule: "eslint-baseline",
          file,
          message: `${file} has ${n} ${what}, "${key}" allows ${limit} — remove the new ones.`,
        });
      } else if (n < limit) {
        stale(key, file, `${limit} recorded, ${n} now`);
      }
    }
  }

  for (const file of BASELINE["eslint:child-process"] ?? []) {
    const src = source(file);
    if (src === null || !ratchet.importsChildProcess(src)) {
      stale("eslint:child-process", file, "it no longer imports child_process");
    }
  }
}

// ── Main ──────────────────────────────────────────────────────────────────

const errors = [];
const warnings = [];

const CHECKS = [
  ["handler-naming", () => checkHandlerNaming(warnings)],
  ["handler-test-coverage", () => checkHandlerTestCoverage(errors)],
  ["features-cross-import", () => checkWebviewFeaturesCrossImport(errors)],
  ["mark-parity", () => checkMarkParity(errors)],
  ["config-bypass", () => checkConfigBypass(errors)],
  ["window-global-allowlist", () => checkWindowGlobalAllowlist(errors)],
  ["settings-registry-parity", () => checkSettingsRegistryParity(errors)],
  ["command-palette-parity", () => checkCommandPaletteParity(errors)],
  ["duplicate-utility-ban", () => checkDuplicateUtilityBan(errors)],
  ["container-format-agnostic", () => checkContainerFormatAgnostic(errors)],
  ["modal-backdrop-no-close", () => checkModalBackdropNoClose(warnings)],
  [
    "webview-feature-cross-import",
    () => checkWebviewFeatureCrossImport(errors),
  ],
  ["webview-core-inversion", () => checkWebviewCoreInversion(errors)],
  ["layer-inversion", () => checkLayerInversion(errors)],
  ["feature-barrel-self-import", () => checkFeatureBarrelSelfImport(errors)],
  ["core-graph-boundary", () => checkCoreGraphBoundary(errors)],
  ["cli-boundary", () => checkCliBoundary(errors)],
  ["host-console", () => checkHostConsole(errors)],
  [
    "webview-custom-event-literal",
    () => checkWebviewCustomEventLiteral(errors),
  ],
  [
    "webview-lower-layer-imports-feature",
    () => checkWebviewLowerImportsFeature(errors),
  ],
  ["affects-configuration-key", () => checkAffectsConfigurationKeys(errors)],
  ["innerhtml-unescaped", () => checkInnerHtmlUnescaped(errors)],
  ["webview-html-shell", () => checkWebviewHtmlShell(errors)],
  ["raw-create-webview-panel", () => checkRawCreateWebviewPanel(errors)],
  ["raw-init-injection", () => checkRawInitInjection(errors)],
  ["diagram-cli-seam", () => checkDiagramCliSeam(errors)],
  ["raw-post-message", () => checkRawPostMessage(errors)],
  ["literal-message-type", () => checkLiteralMessageType(errors)],
  ["show-message", () => checkShowMessage(errors)],
  ["output-channel", () => checkOutputChannel(errors)],
  ["long-running-operation", () => checkLongRunningOperation(errors)],
  ["debug-spec", () => checkDebugSpec(errors)],
  ["eslint-baseline", () => checkEslintBaseline(errors)],
];

const onlyRules = process.env.LINT_ARCH_RULES
  ? new Set(process.env.LINT_ARCH_RULES.split(",").map((s) => s.trim()))
  : null;
for (const [id, run] of CHECKS) {
  if (!onlyRules || onlyRules.has(id)) run();
}

// Print warnings (non-blocking)
if (warnings.length > 0) {
  console.warn("\n⚠  Architecture warnings (non-blocking):");
  for (const w of warnings) {
    console.warn(`  [${w.rule}] ${w.file}\n    ${w.message}`);
  }
}

// Print errors and exit non-zero if any
if (errors.length > 0) {
  console.error(
    `\n✗  Architecture lint failed — ${errors.length} violation(s):\n`,
  );
  for (const e of errors) {
    console.error(`  [${e.rule}] ${e.file}\n    ${e.message}\n`);
  }
  process.exit(1);
} else {
  const warnNote =
    warnings.length > 0 ? ` (${warnings.length} warning(s))` : "";
  console.log(`✓  Architecture lint passed${warnNote}`);
}

#!/usr/bin/env node
/**
 * lint-message-contracts.js
 *
 * Static analysis: every webview→host message must have a *reachable*
 * handler on the extension host side, from every entry point that can
 * actually send it.
 *
 * "Reachable" means one of:
 *   - router.register(MessageType.X, ...) in any src/editor/handlers/ file,
 *     or a `case MessageType.X:` in MarkdownEditorProvider.ts — handled on
 *     the main editor webview's own router (always live).
 *   - a `case MessageType.X:` in SettingsPanel.ts's handleSettingsMessage()
 *     AND MessageType.X is also listed in settingsBridgeHandler.ts's
 *     BRIDGE_TYPES — handleSettingsMessage() is reachable two different
 *     ways (the standalone Settings tab's own onDidReceiveMessage, and the
 *     in-editor Settings overlay via the bridge plugin); a case existing is
 *     NOT sufficient on its own, since the overlay is a *separate* hop that
 *     can silently drop the message if it isn't in BRIDGE_TYPES.
 *
 * This two-hop check exists because of a real incident: BRIDGE_TYPES used to
 * be derived from a naming-convention guess ("starts with settings." or
 * "quickPrompts."), which missed every "integrations.*"/"mcp.*"/"indexer.*"/
 * "graph.*" message. SettingsPanel.ts had a real `case` for
 * "handled" — but the in-editor overlay (the default way Settings opens)
 * could never reach it: clicking Install just silently did nothing, no
 * error, no toast, forever "Installing…".
 * and settingsBridgeHandler.ts's own comment for the full story.
 *
 * The message universe checked is the union of:
 *   - every key in WebviewToHostPayloadMap (typed messages), and
 *   - every `type: MessageType.X` object-literal key found anywhere under
 *     src/webview/ (covers untyped messages too — most Settings/MCP/
 *     Integrations messages fall back to `Record<string, unknown>` and are
 *     invisible to the typed map alone).
 *
 * Exits 1 and prints gaps if any message has no reachable handler.
 * Messages in KNOWN_GAPS/KNOWN_OVERLAY_GAPS are intentionally excluded
 * (documented below — every entry must say why).
 */
"use strict";

const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..", "..");
const MESSAGE_TYPES_FILE = path.join(ROOT, "src/shared/messageTypes.ts");
const HANDLERS_DIR = path.join(ROOT, "src/editor/handlers");
const PROVIDER_FILE = path.join(ROOT, "src/editor/MarkdownEditorProvider.ts");
const SETTINGS_PANEL_FILE = path.join(ROOT, "src/editor/SettingsPanel.ts");
const SETTINGS_BRIDGE_FILE = path.join(
  ROOT,
  "src/editor/handlers/settingsBridgeHandler.ts",
);
const SETTINGS_HANDLERS_DIR = path.join(ROOT, "src/editor/handlers/settings");
const WEBVIEW_DIR = path.join(ROOT, "src/webview");
/**
 * Host-side files outside HANDLERS_DIR/PROVIDER_FILE that own their own
 * message dispatch for a specific standalone webview panel (not the main
 * editor's router) — e.g. the D3 knowledge-graph panel's own
 * onDidReceiveMessage in graphPanel.ts, and diagramCustomEditors.ts's shared
 * save path for the .bpmn/.xlsx custom text editors.
 */
const EXTRA_HANDLER_FILES = [
  "src/editor/diagramCustomEditors.ts",
  "src/editor/diagramViewerPanel.ts",
  "src/editor/modelerPanel.ts",
  "src/editor/diagramCliFileEditor.ts",
  "src/editor/diagramFileDocumentSync.ts",
  "src/editor/ofkFileEditor.ts",
  "src/editor/pdf/pdfCustomEditor.ts",
  "src/editor/office/officeCustomEditor.ts",
  "src/editor/htmlOutlineEditor.ts",
  "src/editor/xlsx/xlsxCustomEditor.ts",
  "src/features/flow/graphPanel.ts",
  "src/features/skillsLibraryPanel.ts",
  "src/features/home/flowHomeView.ts",
];

/**
 * Messages with no handler anywhere. Each entry must document WHY so the
 * gap doesn't silently accumulate.
 */
const KNOWN_GAPS = {
  // Future: navigation search is scaffolded but handler not yet implemented
  NAVIGATION_SEARCH_REQUEST:
    "Planned feature — handler will be added with the navigation panel provider",
  // SHOW_EMOJI_PICKER is not sent by current webview code; emoji picker is client-side
  SHOW_EMOJI_PICKER:
    "Constant reserved for future VS Code native emoji picker integration",
  // OPEN_GRAPH_CHAT is not yet sent by any webview code — reserved for future graph chat feature
  OPEN_GRAPH_CHAT:
    "Planned feature — graph chat panel handler not yet implemented",
};

/**
 * Messages that have a `case` in SettingsPanel.ts but are intentionally NOT
 * in settingsBridgeHandler.ts's BRIDGE_TYPES — i.e. reachable only from the
 * standalone Settings tab, never from the in-editor overlay. Every entry
 * must document why the overlay doesn't need it; this list should normally
 * be empty, since the overlay is the default way Settings opens today.
 */
const KNOWN_OVERLAY_GAPS = {};

// ── Helpers ───────────────────────────────────────────────────────────────────

/**
 * Keys of the webview→host payload map: the block in messageTypes.ts, plus
 * any `export type <Area>WebviewToHostPayloads = {` block in a
 * src/shared/payloads/*Payloads.ts file that messageTypes.ts intersects into
 * the map (spec 157: `SkillsWebviewToHostPayloads & { … }`, keyed
 * `[<AREA>_MESSAGE_TYPES.X]`, spread into MessageType).
 */
function extractPayloadMapKeys(source) {
  const header =
    /export type WebviewToHostPayloadMap = (?:[\w.]+\s*&\s*)*\{/.exec(source);
  if (!header) {
    throw new Error("WebviewToHostPayloadMap not found in messageTypes.ts");
  }
  const keys = blockKeys(source, header.index, /\[MessageType\.(\w+)\]/g);
  const payloadsDir = path.join(ROOT, "src/shared/payloads");
  for (const name of fs.readdirSync(payloadsDir)) {
    if (!name.endsWith("Payloads.ts")) continue;
    const src = fs.readFileSync(path.join(payloadsDir, name), "utf8");
    const m = /export type \w+WebviewToHostPayloads = \{/.exec(src);
    if (m)
      keys.push(
        ...blockKeys(src, m.index, /\[[A-Z_]+_MESSAGE_TYPES\.(\w+)\]/g),
      );
  }
  return keys;
}

/** Captures of `keyPattern` inside the brace block that starts at `start`. */
function blockKeys(source, start, keyPattern) {
  const mapStart = start;
  let depth = 0;
  let mapEnd = -1;
  for (let i = mapStart; i < source.length; i++) {
    if (source[i] === "{") depth++;
    else if (source[i] === "}") {
      depth--;
      if (depth === 0) {
        mapEnd = i;
        break;
      }
    }
  }

  const block = source.slice(mapStart, mapEnd + 1);
  return [...block.matchAll(keyPattern)].map((m) => m[1]);
}

/** Recursively collects every file under `dir` matching one of `exts`. */
function walkFiles(dir, exts, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(full, exts, out);
    } else if (exts.some((e) => entry.name.endsWith(e))) {
      out.push(full);
    }
  }
  return out;
}

/**
 * Every `MessageType.X` used as an object-literal `type:` value anywhere
 * under src/webview/ — i.e. every message the webview can actually post to
 * the host. Deliberately matches `type:` (assignment), not `type ===`
 * (comparison), so incoming host→webview messages the webview only *reads*
 * don't get treated as outgoing messages it sends.
 */
function extractWebviewPostedTypes(webviewFiles) {
  const found = new Set();
  for (const file of webviewFiles) {
    const src = fs.readFileSync(file, "utf8");
    for (const m of src.matchAll(/\btype\s*:\s*MessageType\.(\w+)/g)) {
      found.add(m[1]);
    }
  }
  return found;
}

function isHandledViaEditorRouter(constant, handlerSources, providerSource) {
  const routerPat = new RegExp(
    `router\\.register\\(\\s*MessageType\\.${constant}\\b`,
  );
  const casePat = new RegExp(`case\\s+MessageType\\.${constant}:`);
  // `msg.type === MessageType.X` (or `==`) — e.g. bpmnHandler.ts's own
  // onDidReceiveMessage doing a direct comparison instead of case/switch.
  // (Not `!==`: settingsBridgeHandler.ts excludes types that way, which
  // must not read as "handled".)
  const comparisonPat = new RegExp(
    `(?<!!)===?\\s*MessageType\\.${constant}\\b`,
  );
  // `saveType: MessageType.X` / `cancelType: MessageType.X` /
  // `changedType: MessageType.X` — the config object handed to the shared
  // panelDispatcher.ts / diagramFileDocumentSync.ts, which do the actual
  // `msg.type === ...` comparison themselves (so `constant` never appears
  // next to `===` in the *handler* file — only in the shared helper, compared
  // against a variable, not a literal `MessageType.X`).
  const dispatcherConfigPat = new RegExp(
    `\\b(?:saveType|cancelType|previewType|changedType)\\s*:\\s*MessageType\\.${constant}\\b`,
  );

  for (const src of handlerSources) {
    if (
      routerPat.test(src) ||
      casePat.test(src) ||
      comparisonPat.test(src) ||
      dispatcherConfigPat.test(src)
    ) {
      return true;
    }
  }
  return casePat.test(providerSource) || routerPat.test(providerSource);
}

/**
 * Does the Settings panel handle MessageType.X? Its handlers are a registry
 * (SETTINGS_MESSAGE_HANDLERS, composed from src/editor/handlers/settings/
 * *SettingsHandler.ts maps keyed `[MessageType.X]: handler`); a legacy
 * `case MessageType.X:` in SettingsPanel.ts also counts.
 */
function isHandledViaSettingsPanel(constant, settingsPanelSource) {
  const casePat = new RegExp(`case\\s+MessageType\\.${constant}:`);
  const keyPat = new RegExp(`\\[MessageType\\.${constant}\\]\\s*:`);
  return casePat.test(settingsPanelSource) || keyPat.test(settingsPanelSource);
}

/**
 * Is MessageType.X reachable from the in-editor overlay via
 * settingsBridgeHandler.ts? Either BRIDGE_TYPES is derived from
 * SETTINGS_MESSAGE_HANDLERS (every registered type is forwarded except the
 * ones it filters out with `type !== MessageType.X`), or it lists X.
 */
function isBridgedToOverlay(constant, bridgeSource) {
  const derived = /Object\.keys\(\s*SETTINGS_MESSAGE_HANDLERS/.test(
    bridgeSource,
  );
  const excluded = new RegExp(`!==\\s*MessageType\\.${constant}\\b`).test(
    bridgeSource,
  );
  if (derived) return !excluded;
  const pat = new RegExp(`MessageType\\.${constant}\\b`);
  return pat.test(bridgeSource);
}

// ── Panel message-protocol check (spec 105) ────────────────────────────────────
//
// The standalone diagram-editor panels (BPMN, Gantt, Excalidraw, Spreadsheet,
// and the shared diagramCustomEditors.ts save path) used to hand-roll their own
// untyped `{command: "save"|"cancel"|"preview"}` protocol between the webview
// panel app and its extension-host handler, instead of using `MessageType`. This
// check scans those specific files (and the graph panel) for a regression back
// to that pattern — a raw `command`/literal-string `type` check not sourced from
// `MessageType`.
const PANEL_FILES = [
  "src/webview/bpmn-panel/BpmnApp.tsx",
  "src/webview/components/ModelerPanel.tsx",
  "src/webview/excalidraw-panel/ExcalidrawApp.tsx",
  "src/webview/spreadsheet-panel/SpreadsheetApp.tsx",
  "src/editor/handlers/modelerHandler.ts",
  "src/editor/modelerPanel.ts",
  "src/editor/handlers/excalidrawHandler.ts",
  "src/editor/handlers/spreadsheetHandler.ts",
  "src/editor/diagramCustomEditors.ts",
  "src/webview/graph-panel/graphWebview.ts",
  "src/features/flow/graphPanel.ts",
  "src/webview/skills-panel/SkillsLibraryApp.tsx",
  "src/webview/home-panel/FlowHomeApp.tsx",
  "src/features/skillsLibraryPanel.ts",
  "src/features/home/flowHomeView.ts",
];

// Patterns that indicate a regression to the old untyped protocol.
const REGRESSION_PATTERNS = [
  /\bcommand\s*:\s*["']\w+["']/, // { command: "save" }
  /\bcommand\s*===\s*["']\w+["']/, // msg.command === "save"
  /\btype\s*:\s*["']graph:\w[\w-]*["']/, // { type: "graph:refresh" } — should be MessageType.GRAPH_*
  /\btype\s*===\s*["']graph:\w[\w-]*["']/, // message.type === "graph:refresh"
];

function checkPanelMessageContracts() {
  const violations = [];
  for (const relPath of PANEL_FILES) {
    const filePath = path.join(ROOT, relPath);
    if (!fs.existsSync(filePath)) continue;
    const lines = fs.readFileSync(filePath, "utf8").split("\n");
    lines.forEach((line, idx) => {
      for (const pattern of REGRESSION_PATTERNS) {
        if (pattern.test(line)) {
          violations.push(`${relPath}:${idx + 1}  ${line.trim()}`);
        }
      }
    });
  }
  return violations;
}

// ── Main ──────────────────────────────────────────────────────────────────────

function run() {
  const messageTypesSrc = fs.readFileSync(MESSAGE_TYPES_FILE, "utf8");
  const typedKeys = extractPayloadMapKeys(messageTypesSrc);

  const webviewFiles = walkFiles(WEBVIEW_DIR, [".ts", ".tsx"]);
  const postedKeys = extractWebviewPostedTypes(webviewFiles);

  // Union: every typed message, plus every untyped message actually posted
  // by webview code. A key can be in messageTypes.ts but never posted (e.g.
  // reserved for a planned feature) — still worth checking so KNOWN_GAPS
  // stays honest.
  const keys = [...new Set([...typedKeys, ...postedKeys])];

  const handlerSources = fs
    .readdirSync(HANDLERS_DIR)
    .filter((f) => f.endsWith(".ts"))
    .map((f) => fs.readFileSync(path.join(HANDLERS_DIR, f), "utf8"))
    .concat(
      EXTRA_HANDLER_FILES.map((relPath) =>
        fs.readFileSync(path.join(ROOT, relPath), "utf8"),
      ),
    );

  const providerSrc = fs.readFileSync(PROVIDER_FILE, "utf8");
  const settingsPanelSrc = [SETTINGS_PANEL_FILE]
    .concat(
      fs.existsSync(SETTINGS_HANDLERS_DIR)
        ? fs
            .readdirSync(SETTINGS_HANDLERS_DIR)
            .filter((f) => f.endsWith(".ts"))
            .map((f) => path.join(SETTINGS_HANDLERS_DIR, f))
        : [],
    )
    .map((f) => fs.readFileSync(f, "utf8"))
    .join("\n");
  const bridgeSrc = fs.readFileSync(SETTINGS_BRIDGE_FILE, "utf8");

  const results = keys.map((key) => {
    const viaEditorRouter = isHandledViaEditorRouter(
      key,
      handlerSources,
      providerSrc,
    );
    const viaSettingsPanel = isHandledViaSettingsPanel(key, settingsPanelSrc);
    const bridged = viaSettingsPanel && isBridgedToOverlay(key, bridgeSrc);
    return {
      key,
      viaEditorRouter,
      viaSettingsPanel,
      bridged,
      // Reachable from at least one live entry point.
      handled: viaEditorRouter || bridged,
      // Has a case in SettingsPanel.ts, reachable from the standalone
      // tab, but NOT reachable from the in-editor overlay.
      overlayGap: viaSettingsPanel && !bridged && !viaEditorRouter,
      knownGap: Object.prototype.hasOwnProperty.call(KNOWN_GAPS, key),
      knownOverlayGap: Object.prototype.hasOwnProperty.call(
        KNOWN_OVERLAY_GAPS,
        key,
      ),
    };
  });

  const covered = results.filter((r) => r.handled);
  const knownGaps = results.filter(
    (r) => !r.handled && !r.overlayGap && r.knownGap,
  );
  const unhandled = results.filter(
    (r) => !r.handled && !r.overlayGap && !r.knownGap,
  );
  const knownOverlayGaps = results.filter(
    (r) => r.overlayGap && r.knownOverlayGap,
  );
  const unhandledOverlayGaps = results.filter(
    (r) => r.overlayGap && !r.knownOverlayGap,
  );

  const total = keys.length;
  console.log(`\nMessage contract audit — ${total} webview→host messages\n`);
  console.log(`  Handled:    ${covered.length}`);

  if (knownGaps.length > 0) {
    console.log(`  Known gaps: ${knownGaps.length}`);
    for (const g of knownGaps) {
      console.log(`    MessageType.${g.key} — ${KNOWN_GAPS[g.key]}`);
    }
  }

  if (knownOverlayGaps.length > 0) {
    console.log(`  Known overlay-only gaps: ${knownOverlayGaps.length}`);
    for (const g of knownOverlayGaps) {
      console.log(`    MessageType.${g.key} — ${KNOWN_OVERLAY_GAPS[g.key]}`);
    }
  }

  let failed = false;

  if (unhandled.length > 0) {
    failed = true;
    console.error(
      `\n  UNHANDLED (${unhandled.length}) — no handler anywhere for this message:\n`,
    );
    for (const u of unhandled) {
      console.error(`    MessageType.${u.key}`);
    }
    console.error(
      "\n  Fix: router.register(MessageType.X, handler) in a src/editor/handlers/ file,\n" +
        "       add a case to the switch in MarkdownEditorProvider.handleWebviewMessage(),\n" +
        "       or add a [MessageType.X] handler to a src/editor/handlers/settings/\n" +
        "       *SettingsHandler.ts map (the in-editor overlay forwards it automatically).\n" +
        "       If the handler lives in a standalone panel host outside src/editor/handlers/\n" +
        "       (for example src/editor/*Panel*.ts), add that file to EXTRA_HANDLER_FILES in\n" +
        "       harness/checks/lint-message-contracts.js so this check scans it.\n" +
        "       If the gap is intentional, add it to KNOWN_GAPS in harness/checks/lint-message-contracts.js\n" +
        "       with a clear explanation.\n",
    );
  }

  if (unhandledOverlayGaps.length > 0) {
    failed = true;
    console.error(
      `\n  UNREACHABLE FROM THE IN-EDITOR OVERLAY (${unhandledOverlayGaps.length}) — handled in\n` +
        "  SettingsPanel.ts but missing from settingsBridgeHandler.ts's BRIDGE_TYPES. This is the\n" +
        "  exact shape of the bug that silently hung the MCP install button: the standalone\n" +
        "  Settings tab would work, but the in-editor overlay (the default entry point) posts\n" +
        "  the message into a void — no handler, no error, nothing.\n",
    );
    for (const g of unhandledOverlayGaps) {
      console.error(`    MessageType.${g.key}`);
    }
    console.error(
      "\n  Fix: settingsBridgeHandler.ts's BRIDGE_TYPES must cover MessageType.X — it derives\n" +
        "       from SETTINGS_MESSAGE_HANDLERS, so check X is not filtered out there.\n" +
        "       If the overlay genuinely should not support it, add it to KNOWN_OVERLAY_GAPS in\n" +
        "       harness/checks/lint-message-contracts.js with a clear explanation.\n",
    );
  }

  if (failed) {
    process.exit(1);
  }

  console.log("\n  All webview→host messages have a reachable handler.\n");

  const panelViolations = checkPanelMessageContracts();
  if (panelViolations.length > 0) {
    console.error(
      `\n  Panel message-contract check FAILED — ${panelViolations.length} regression(s) to untyped command/string protocol:\n`,
    );
    for (const v of panelViolations) {
      console.error(`    ${v}`);
    }
    console.error(
      "\n  Fix: use MessageType.<PANEL>_PANEL_SAVE/CANCEL (or MessageType.GRAPH_*) instead\n" +
        '       of a raw "command"/string-literal "type" check. See spec 105\n' +
        "       (webview-architecture-consolidation) for the full migration contract.\n",
    );
    process.exit(1);
  }
  console.log(
    "  Panel message-contract check passed — no untyped command/string protocol regressions.\n",
  );
}

run();

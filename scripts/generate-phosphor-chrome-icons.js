#!/usr/bin/env node
/**
 * Generates src/webview/icons/phosphorIcons.ts: Phosphor Duotone SVG bodies
 * for the Flow chrome icon names used by Icon.tsx and createIcon().
 *
 * Run: node scripts/generate-phosphor-chrome-icons.js [--check]
 * Edit the MAP below to add an icon; the source is @phosphor-icons/core.
 */
const fs = require("fs");
const path = require("path");
const prettier = require("prettier");

const ROOT = path.resolve(__dirname, "..");
const OUT = path.join(ROOT, "src/webview/icons/phosphorIcons.ts");
const ASSETS = path.join(
  ROOT,
  "node_modules/@phosphor-icons/core/assets/duotone",
);

// Flow chrome icon name -> Phosphor base name.
const MAP = {
  account: "user-circle",
  actions: "lightning",
  add: "plus",
  "arrow-both": "arrows-horizontal",
  "arrow-down": "arrow-down",
  "arrow-left": "arrow-left",
  "arrow-right": "arrow-right",
  "arrow-swap": "arrows-left-right",
  "arrow-up": "arrow-up",
  "align-bottom": "align-bottom-simple",
  "align-center": "align-center-horizontal-simple",
  "align-left": "align-left-simple",
  "align-middle": "align-center-vertical-simple",
  "align-right": "align-right-simple",
  "align-top": "align-top-simple",
  "bell": "bell",
  "body": "text-t",
  "bold": "text-b",
  "book": "book-open",
  "bookmark": "bookmark-simple",
  "bracket": "brackets-angle",
  "check": "check",
  "checklist": "list-checks",
  "chevron-down": "caret-down",
  "chevron-left": "caret-left",
  "chevron-right": "caret-right",
  "circle-slash": "prohibit",
  "clear-all": "broom",
  "clippy": "clipboard-text",
  "close": "x",
  "cloud-download": "cloud-arrow-down",
  "cloud-upload": "cloud-arrow-up",
  "code": "code",
  "collapse-all": "arrows-in-simple",
  "comment": "chat-circle",
  "comment-discussion": "chats",
  "copy": "copy",
  "database": "database",
  "debug-disconnect": "plug",
  "discard": "arrow-u-up-left",
  "distribute-horizontal": "arrows-out-line-horizontal",
  "duplicate": "copy-simple",
  "distribute-vertical": "arrows-out-line-vertical",
  "edit": "pencil-simple",
  "edit-session": "pencil-simple",
  "ellipsis": "dots-three",
  "eraser": "eraser",
  "error": "x-circle",
  "expand-all": "arrows-out-simple",
  "export": "export",
  "eye": "eye",
  "eye-closed": "eye-closed",
  "file": "file",
  "file-binary": "file-dashed",
  "file-code": "file-code",
  "file-doc": "file-doc",
  "file-media": "file-image",
  "file-ppt": "file-ppt",
  "file-xls": "file-xls",
  "file-pdf": "file-pdf",
  "file-text": "file-text",
  "fit": "frame-corners",
  "flame": "fire",
  "folder-opened": "folder-open",
  "git-commit": "git-commit",
  "go-to-file": "arrow-square-out",
  "graph": "graph",
  "help": "question",
  "history": "clock-counter-clockwise",
  "horizontal-rule": "minus",
  "info": "info",
  "italic": "text-italic",
  "layout": "layout",
  "layout-sidebar-right": "sidebar-simple",
  "lightbulb": "lightbulb",
  "link": "link",
  "link-break": "link-break",
  "link-external": "arrow-square-out",
  "list-ordered": "list-numbers",
  "list-tree": "tree-view",
  "list-unordered": "list-bullets",
  "loading": "circle-notch",
  "lock": "lock",
  "markdown": "file-md",
  "megaphone": "megaphone",
  "moon": "moon",
  "move-origin": "crosshair",
  "new-file": "file-plus",
  "output": "terminal-window",
  "overflow": "dots-three",
  "package": "package",
  "paintcan": "paint-bucket",
  "pause": "pause",
  "pen-nib": "pen-nib",
  "pencil": "pencil",
  "play": "play",
  "preview": "eye",
  "projector-screen": "projector-screen",
  "primary": "circle",
  "pulse": "pulse",
  "question": "question",
  "quote": "quotes",
  "redo": "arrow-u-up-right",
  "refresh": "arrow-clockwise",
  "replace": "arrows-clockwise",
  "report": "flag",
  "save": "floppy-disk",
  "save-as": "floppy-disk",
  "resize": "resize",
  "screen-cut": "crop",
  "screen-full": "corners-out",
  "screen-normal": "corners-in",
  "search": "magnifying-glass",
  "select-all": "selection-all",
  "server-environment": "hard-drives",
  "server-process": "cpu",
  "settings": "gear",
  "settings-gear": "gear",
  "shield": "shield",
  "sparkle": "sparkle",
  "squares-four": "squares-four",
  "status": "pulse",
  "strikethrough": "text-strikethrough",
  "sun": "sun",
  "sun-horizon": "sun-horizon",
  "symbol-color": "palette",
  "symbol-numeric": "hash",
  "symbol-property": "sliders-horizontal",
  "symbol-string": "text-aa",
  "sync": "arrows-clockwise",
  "target": "target",
  "tasklist": "list-checks",
  "text-size": "text-aa",
  "trash": "trash",
  "type-hierarchy": "tree-structure",
  "warning": "warning-circle",
  "word-wrap": "text-align-justify",
  "zap": "lightning",
  "zoom": "magnifying-glass",
  "zoom-in": "magnifying-glass-plus",
  "zoom-out": "magnifying-glass-minus",
  "check-circle": "check-circle",
  "circle-outline": "circle",
  "clock": "clock",
  "columns": "columns",
  "columns-plus-left": "columns-plus-left",
  "columns-plus-right": "columns-plus-right",
  "cursor-text": "cursor-text",
  "dots-six": "dots-six",
  "arrow-counter-clockwise": "arrow-counter-clockwise",
  "arrows-down-up": "arrows-down-up",
  "file-md": "file-md",
  "folder": "folder",
  "fold-up": "caret-double-up",
  "git-compare": "git-diff",
  "git-diff": "git-diff",
  "grid-four": "grid-four",
  "gripper": "dots-six",
  "highlighter-circle": "highlighter-circle",
  "inbox": "tray",
  "note": "note",
  "note-pencil": "note-pencil",
  "rows": "rows",
  "rows-plus-bottom": "rows-plus-bottom",
  "rows-plus-top": "rows-plus-top",
  "stack": "stack",
  "tag": "tag",
  "git-branch": "git-branch",
  "table": "table",
  "table-row-insert": "rows-plus-bottom",
  "table-row-delete": "rows",
  "table-column-insert": "columns-plus-right",
  "table-column-delete": "columns",
  "table-row-insert-above": "rows-plus-top",
  "table-row-insert-below": "rows-plus-bottom",
  "table-column-insert-left": "columns-plus-left",
  "table-column-insert-right": "columns-plus-right",
  "table-delete": "table",
  "table-header-row": "table",
  "table-to-panels": "columns",
  "table-from-panels": "rows",
  "text-align-left": "text-align-left",
  "text-align-centre": "text-align-center",
  "text-align-right": "text-align-right",
  "sort-az": "sort-ascending",
  "sort-za": "sort-descending",
  "space-evenly-horizontal": "arrows-in-line-horizontal",
  "space-evenly-vertical": "arrows-in-line-vertical",
  "undo": "arrow-u-up-left",
};

function bodyFor(base) {
  const file = path.join(ASSETS, `${base}-duotone.svg`);
  if (!fs.existsSync(file)) {
    throw new Error(`Missing Phosphor Duotone icon: ${base} (${file})`);
  }
  const svg = fs.readFileSync(file, "utf8").trim();
  const start = svg.indexOf(">") + 1;
  const end = svg.lastIndexOf("</svg>");
  if (start <= 0 || end < start) throw new Error(`Bad SVG for ${base}`);
  return svg.slice(start, end).replace(/\s*\n\s*/g, "");
}

async function build() {
  const entries = Object.entries(MAP).sort(([a], [b]) =>
    a < b ? -1 : a > b ? 1 : 0,
  );
  const lines = [
    "// Generated by scripts/generate-phosphor-chrome-icons.js — do not edit.",
    "// Phosphor Icons Duotone, MIT License (https://phosphoricons.com).",
    "",
    'export const PHOSPHOR_VIEWBOX = "0 0 256 256";',
    "",
    "export const PHOSPHOR_CHROME_ICONS: Readonly<Record<string, string>> = {",
    ...entries.map(([name, base]) => `  ${JSON.stringify(name)}: ${JSON.stringify(bodyFor(base))},`),
    "};",
    "",
  ];
  const config = (await prettier.resolveConfig(OUT)) ?? {};
  return prettier.format(lines.join("\n"), { ...config, parser: "typescript" });
}

async function main() {
  const text = await build();
  if (process.argv.includes("--check")) {
    const current = fs.existsSync(OUT) ? fs.readFileSync(OUT, "utf8") : "";
    if (current !== text) {
      console.error("✗ Phosphor chrome icons are out of date; run npm run generate:phosphor-icons");
      process.exit(1);
    }
    console.log("✓ Phosphor chrome icons are up to date");
  } else {
    fs.writeFileSync(OUT, text);
    console.log(`✓ Phosphor chrome icons → ${path.relative(ROOT, OUT)} (${Object.keys(MAP).length})`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

/**
 * Single source of truth for every `flow.*` setting: its VS Code JSON schema
 * and the `ExtensionConfig` field it maps to. `package.json`'s
 * `contributes.configuration.properties` is generated from here by
 * `scripts/generate-settings-schema.js`; `ExtensionConfig` is read generically
 * from this registry. Adding a setting: add an entry below, run
 * `npm run generate:settings-schema`, and add the field to `ExtensionConfig`.
 * `lint:arch` `settings-registry-parity` fails if `package.json` drifts.
 */

import type { SettingRegistryEntry } from "./settingsRegistryTypes";
import { SHEET_SETTINGS } from "./sheetSettings";

export type { SettingRegistryEntry };

/** Every `flow.<key>` setting this extension declares. */
export const SETTINGS_REGISTRY: SettingRegistryEntry[] = [
  {
    key: "mediaPath",
    configField: "mediaPath",
    type: "string",
    default: "media",
    description:
      "Subfolder name for saved media files (images, attachments). Only used when Media Path Base is 'relativeToDocument' or 'workspaceFolder'.",
    uiVisible: true,
  },
  {
    key: "mediaPathBase",
    configField: "mediaPathBase",
    type: "string",
    default: "relativeToDocument",
    enum: ["sameNameFolder", "relativeToDocument", "workspaceFolder"],
    enumDescriptions: [
      "Save media in a folder with the same name as the markdown file (e.g., my-doc/ next to my-doc.md).",
      "Save media in the media subfolder next to the current markdown file (default).",
      "Save media in a subfolder relative to the workspace root.",
    ],
    description: "Controls where media files (images, attachments) are saved.",
    uiVisible: true,
  },
  {
    key: "chromePath",
    configField: "chromePath",
    type: "string",
    default: "",
    markdownDescription:
      "Path to Google Chrome or Chromium executable for PDF export. Leave empty to auto-detect.\n\n**Download Chrome:**\n- [Windows/Mac/Linux](https://www.google.com/chrome/)\n- [Chromium (open source)](https://www.chromium.org/getting-involved/download-chromium/)\n\n**Common paths:**\n- **Mac:** `/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`\n- **Windows:** `C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe`\n- **Linux:** `/usr/bin/google-chrome` or `/usr/bin/chromium`",
    uiVisible: true,
  },
  {
    key: "conversion.extractEmbeddedMedia",
    configField: "conversionExtractEmbeddedMedia",
    type: "boolean",
    default: true,
    description:
      "When converting a document to Markdown (e.g. .docx, .pptx), keep its images: save each one to the media folder (Media Path Base + Media Path) and link it from the Markdown. When off, images are dropped.",
    uiVisible: true,
  },
  {
    key: "imageResize.skipWarning",
    configField: "imageResizeSkipWarning",
    type: "boolean",
    default: false,
    description:
      "Skip the warning dialog when resizing images. When enabled, images will be resized immediately without confirmation.",
    uiVisible: true,
  },
  {
    key: "theme",
    configField: "theme",
    type: "string",
    default: "light",
    enum: ["light", "evening", "dark"],
    enumDescriptions: [
      "Daylight — light UI and light content",
      "Evening — dark UI, light content",
      "Night — dark UI and dark content",
    ],
    description:
      "Theme mode. Daylight, Evening (dark UI with a light content page) or Night — the editor uses its own color palette, independent of VS Code theme.",
    uiVisible: true,
  },
  {
    key: "themePreset",
    configField: "themePreset",
    type: "string",
    default: "flow",
    enum: [
      "flow",
      "cupertino-crisp",
      "executive-navy",
      "warm-editorial",
      "obsidian-craft",
      "nordic-paper",
      "fintech-slate",
      "monochrome-void",
      "emerald-strategy",
      "rose-lumiere",
      "lavender-atelier",
    ],
    enumDescriptions: [
      "Original Flow palette",
      "Cupertino Crisp — Apple-inspired, spacious and ultra-clean",
      "Executive Navy — McKinsey-inspired, structured and boardroom-ready",
      "Warm Editorial — Rose / Anthropic-inspired, calm and literary",
      "Obsidian Craft — Linear-inspired, sleek and precision-engineered",
      "Nordic Paper — Notion / iA Writer-inspired, minimalist and tactile",
      "Fintech Slate — Stripe-inspired, polished technical documentation",
      "Monochrome Void — Vercel-inspired, stark and zero-distraction",
      "Emerald Strategy — BCG-inspired, analytical and crisp",
      "Rosé Lumière — editorial blush, champagne and deep plum ink",
      "Lavender Atelier — botanical lilac, pearl and aubergine",
    ],
    description:
      "Curated Flow palette family. The mode in flow.theme stays independent; this chooses the colour theme. Flow keeps the original palette.",
    uiVisible: true,
  },
  {
    key: "home.enabled",
    configField: "homeEnabled",
    type: "boolean",
    default: true,
    markdownDescription:
      "**Deprecated**: Flow Home is always available in the Activity Bar. This setting is kept only so existing `settings.json` files stay valid; its value is ignored.",
    deprecationMessage:
      "Deprecated: Flow Home is always available and this setting is ignored. You can remove it from settings.json.",
    uiVisible: false,
  },
  {
    key: "homePanelTheme",
    configField: "homePanelTheme",
    type: "string",
    default: "vscode",
    enum: ["vscode", "flow"],
    enumDescriptions: [
      "Follow the active VS Code color theme (recommended)",
      "Use the Flow theme chosen by flow.theme",
    ],
    description:
      "Theme of the Flow Home sidebar panel. VS Code follows the active VS Code color theme; Flow uses the Flow palette, independent of VS Code. The editor itself is unaffected: see flow.theme.",
    uiVisible: true,
  },
  {
    key: "themeOverride",
    configField: "themeOverride",
    type: "string",
    default: "light",
    enum: ["light", "dark"],
    description:
      "Deprecated: replaced by flow.theme. Copied to the new setting on activation; removed in a future release.",
    deprecationMessage:
      "Deprecated: use flow.theme instead. Your value is copied automatically.",
    uiVisible: false,
  },
  {
    key: "tocMaxDepth",
    configField: "tocMaxDepth",
    type: "number",
    default: 3,
    minimum: 1,
    maximum: 6,
    description:
      "Maximum heading depth shown in the Table of Contents pane (1 = H1 only, 3 = H1–H3, 6 = all levels).",
    uiVisible: true,
  },
  {
    key: "pdf.preRenderPages",
    configField: "pdfPreRenderPages",
    type: "number",
    default: 3,
    minimum: 1,
    maximum: 8,
    description:
      "How many pages the PDF viewer draws ahead of the ones on screen, in the direction you are scrolling. Higher values make scrolling smoother and use more CPU and memory in the background.",
    uiVisible: true,
  },
  {
    key: "preserveHtmlComments",
    configField: "preserveHtmlComments",
    type: "boolean",
    default: true,
    markdownDescription:
      "**Preserve HTML Comments**: When enabled, HTML comments (`<!-- ... -->`) in markdown files are retained during editing and round-trip on save. Comments are shown as subtle badges in the editor.",
    uiVisible: true,
  },
  {
    key: "review.commentAuthor",
    configField: "reviewCommentAuthor",
    type: "string",
    default: "",
    markdownDescription:
      "**Review comment author**: name written in new review comments (`%% Name: comment %%`). When empty, the composer asks once and saves your answer here.",
    uiVisible: true,
  },
  {
    key: "markdown.collapseSoftLineBreaks",
    configField: "collapseSoftLineBreaks",
    type: "boolean",
    default: false,
    markdownDescription:
      "**Collapse Soft Line Breaks**: When enabled, a single newline inside a markdown paragraph (without a blank line) flows as normal text instead of rendering as a visible line break. The original newline is preserved on save — only the on-screen display changes.",
    order: 24,
    uiVisible: true,
  },
  {
    key: "table.fullWidth",
    configField: "tableFullWidth",
    type: "boolean",
    default: false,
    description:
      "Stretch Markdown tables to the full editor width instead of collapsing them to their content.",
    uiVisible: true,
  },
  {
    key: "listIndentSpaces",
    configField: "listIndentSpaces",
    type: "string",
    default: "2",
    enum: ["2", "4"],
    enumDescriptions: [
      "2 spaces per nested list level (Flow's default).",
      "4 spaces per nested list level, for editors that require four-space nesting.",
    ],
    description:
      "Spaces used to indent nested list items when saved. Choose 4 for editors that require four-space nesting.",
    uiVisible: true,
  },
  {
    key: "wikilinks.newNoteLocation",
    configField: "wikilinksNewNoteLocation",
    type: "string",
    default: "sameFolder",
    enum: ["sameFolder", "vaultRoot", "customFolder"],
    enumDescriptions: [
      "Create a new note beside the note containing the broken wikilink.",
      "Create a new note at the workspace root.",
      "Create a new note in the folder set by Wikilinks: New note folder.",
    ],
    description:
      "Where Create note creates a note from a broken wikilink (same folder, workspace root, or a custom folder).",
    uiVisible: true,
  },
  {
    key: "wikilinks.newNoteFolder",
    configField: "wikilinksNewNoteFolder",
    type: "string",
    default: "notes",
    description:
      "Workspace-relative folder for new wikilink notes when Wikilinks: New note location is customFolder.",
    uiVisible: true,
  },
  {
    key: "linkGuardian.autoFixOnRename",
    configField: "linkGuardianAutoFixOnRename",
    type: "boolean",
    default: true,
    description:
      "When a file or folder is renamed or moved, offer to fix Markdown links that referenced its old path.",
    uiVisible: true,
  },
  {
    key: "linkGuardian.warnOnDelete",
    configField: "linkGuardianWarnOnDelete",
    type: "boolean",
    default: true,
    description:
      "When a file or folder is deleted, warn if any Markdown links still point to it (these can't be auto-fixed — the target is gone).",
    uiVisible: true,
  },
  {
    key: "linkGuardian.headingRenameRepair",
    configField: "linkGuardianHeadingRenameRepair",
    type: "boolean",
    default: true,
    description:
      "When a saved Markdown file has a heading renamed, offer to fix `#anchor` links in other files that pointed at the old heading; warn when a removed heading still has links pointing at it.",
    uiVisible: true,
  },
  {
    key: "linkGuardian.ignore",
    configField: "linkGuardianIgnore",
    type: "string",
    default:
      "docs/site/\n.vitepress/\nnode_modules/\ndist/\nout/\nbuild/\n.opencode/\n.github/\nvendor/",
    scope: "resource",
    editPresentation: "multilineText",
    markdownDescription:
      "**Link Guardian ignore list**: notes Link Guardian leaves alone, one pattern per line. Matching notes stay in the knowledge graph, but their links are never marked, reported or rewritten. The list is pre-filled; edit it freely.\n\nSyntax follows `.gitignore`: `# comment`, `folder/` (a folder at any depth and everything in it), `/folder/` (workspace root only), `*` and `?` within one path segment, `**` across folders, and `!pattern` to re-include (the last matching line wins). Lines that are not valid patterns are skipped.",
    uiVisible: true,
  },
  {
    key: "compressTables",
    configField: "compressTables",
    type: "boolean",
    default: false,
    description:
      "Minimize padding and alignment spacing in Markdown tables for token savings.",
    order: 25,
    uiVisible: true,
  },
  {
    key: "trimBlankLines",
    configField: "trimBlankLines",
    type: "boolean",
    default: false,
    description:
      "Collapse multiple blank lines outside code blocks to a single blank line.",
    order: 26,
    uiVisible: true,
  },
  {
    key: "paste.extractNestedTables",
    configField: "pasteExtractNestedTables",
    type: "boolean",
    default: true,
    markdownDescription:
      "**Import**: When pasting HTML content that contains nested tables, automatically extract each sub-table into its own linked section. GFM pipe tables do not support nesting.",
    order: 27,
    uiVisible: true,
  },
  {
    key: "paste.aiNameExtractedTables",
    configField: "pasteAiNameExtractedTables",
    type: "boolean",
    default: false,
    markdownDescription:
      "**Import**: Use the configured AI model (Settings → AI) to generate a short descriptive title for each extracted sub-table instead of the generic 'Table N' label. Falls back to column-header heuristic when the AI call times out.",
    order: 28,
    uiVisible: true,
  },
  {
    key: "editorZoomLevel",
    configField: "editorZoomLevel",
    type: "number",
    default: 1,
    minimum: 0.7,
    maximum: 1.5,
    description:
      "Editor zoom level (0.7 = 70%, 1.0 = 100%, 1.5 = 150%). Persisted across all documents.",
    uiVisible: true,
  },
  {
    key: "editorWidth",
    configField: "editorWidth",
    type: "number",
    default: 1920,
    minimum: 600,
    maximum: 2560,
    description:
      "Maximum content width in pixels for the editor (600–2560px). At narrower viewport widths, content will be narrower than this maximum.",
    uiVisible: true,
  },
  {
    key: "pageMarginThreshold",
    configField: "pageMarginThreshold",
    type: "number",
    default: 1000,
    minimum: 400,
    maximum: 2560,
    description:
      "Page width in pixels above which the wider page margins apply. Narrower pages keep the compact margins.",
    uiVisible: true,
  },
  {
    key: "pageMarginWideSide",
    configField: "pageMarginWideSide",
    type: "number",
    default: 96,
    minimum: 16,
    maximum: 320,
    description:
      "Left and right page margin in pixels for wide pages (page width above Page margin threshold).",
    uiVisible: true,
  },
  {
    key: "pageMarginWideTop",
    configField: "pageMarginWideTop",
    type: "number",
    default: 64,
    minimum: 0,
    maximum: 320,
    description:
      "Top and bottom page margin in pixels for wide pages (page width above Page margin threshold).",
    uiVisible: true,
  },
  {
    key: "presentationFontSize",
    configField: "presentationFontSize",
    type: "number",
    default: 1,
    minimum: 1,
    maximum: 1.5,
    description:
      "Presentation mode text size, as a multiple of the editor's normal font size (1.0 = 100%, 1.5 = 150%). Persisted across all documents and workspaces.",
    uiVisible: true,
  },
  {
    key: "presentationPageWidthPct",
    configField: "presentationPageWidthPct",
    type: "number",
    default: 100,
    minimum: 65,
    maximum: 100,
    description:
      "Presentation mode slide width, as a percentage of the available stage width. Persisted across all documents and workspaces.",
    uiVisible: true,
  },
  {
    key: "presentationDividerType",
    configField: "presentationDividerType",
    type: "string",
    default: "hr",
    enum: ["hr", "h1", "h12", "none"],
    enumDescriptions: [
      "--- Divider",
      "--- or Heading 1",
      "--- or Heading 1 & 2",
      "No Divider — show the entire document as a single slide",
    ],
    description:
      "How presentation mode splits the document into slides. Persisted across all documents and workspaces.",
    uiVisible: true,
  },
  {
    key: "fontHeading",
    configField: "fontHeading",
    type: "string",
    default: "Inter",
    enum: [
      "Segoe UI",
      "Arial Nova",
      "Inter",
      "Helvetica Neue",
      "Georgia",
      "Cambria",
      "Palatino Linotype",
      "Charter",
      "Consolas",
      "Cascadia Code",
      "Fira Code",
      "IBM Plex Mono",
    ],
    markdownDescription:
      "**Heading Font**: Font used for headings (H1–H6) in the editor.",
    uiVisible: true,
  },
  {
    key: "fontBody",
    configField: "fontBody",
    type: "string",
    default: "Inter",
    enum: [
      "Segoe UI",
      "Arial Nova",
      "Inter",
      "Helvetica Neue",
      "Georgia",
      "Cambria",
      "Palatino Linotype",
      "Charter",
      "Consolas",
      "Cascadia Code",
      "Fira Code",
      "IBM Plex Mono",
    ],
    markdownDescription:
      "**Body Font**: Font used for body text, UI elements, toolbars, and dialogs throughout the editor.",
    uiVisible: true,
  },
  {
    key: "fontCode",
    configField: "fontCode",
    type: "string",
    default: "IBM Plex Mono",
    enum: [
      "Segoe UI",
      "Arial Nova",
      "Inter",
      "Helvetica Neue",
      "Georgia",
      "Cambria",
      "Palatino Linotype",
      "Charter",
      "Consolas",
      "Cascadia Code",
      "Fira Code",
      "IBM Plex Mono",
    ],
    markdownDescription:
      "**Code Font**: Font used for code blocks and inline code in the editor.",
    uiVisible: true,
  },
  {
    key: "codeBlockWrap",
    configField: "codeBlockWrap",
    type: "boolean",
    default: true,
    markdownDescription:
      "**Code Block Word Wrap**: Wrap long lines in code blocks. Turn this off to scroll long lines horizontally.",
    uiVisible: true,
  },
  {
    key: "aiConnection",
    configField: "aiConnection",
    type: "string",
    default: "disabled",
    enum: ["disabled", "ideAgent", "ollama"],
    enumDescriptions: [
      "Disabled: no AI actions in the editor and no model requests.",
      "Local IDE agent: GitHub Copilot (or any chat model) in VS Code.",
      "Ollama-compatible endpoint: a local or self-hosted model server.",
    ],
    markdownDescription:
      "**AI connection**: where the editor's AI actions send their requests. Disabled hides every AI action in the editor.",
    uiVisible: true,
  },
  {
    key: "ideAgentModel",
    configField: "ideAgentModel",
    type: "string",
    default: "",
    markdownDescription:
      "**Model (Local IDE agent)**: the VS Code chat model id or family for Refine, Explain and table naming. Empty uses the host default.",
    uiVisible: true,
  },
  {
    key: "llmProvider",
    configField: "llmProvider",
    type: "string",
    default: "Disabled",
    enum: ["Disabled", "GitHub Copilot", "Ollama"],
    description:
      "Deprecated: replaced by flow.aiConnection. Copied to the new setting on activation; removed in a future release.",
    deprecationMessage:
      "Deprecated: use flow.aiConnection instead. Your value is copied automatically.",
    uiVisible: false,
  },
  {
    key: "aiModel",
    configField: "aiModel",
    type: "string",
    default: "",
    description:
      "Deprecated: replaced by flow.ideAgentModel. Copied to the new setting on activation; removed in a future release.",
    deprecationMessage:
      "Deprecated: use flow.ideAgentModel instead. Your value is copied automatically.",
    uiVisible: false,
  },
  {
    key: "llmVisionProvider",
    configField: "llmVisionProvider",
    type: "string",
    default: "Disabled",
    enum: ["Disabled", "Ollama"],
    description:
      "Image analysis (Ask AI on images) through the Ollama-compatible endpoint. Only used when the AI connection is the Ollama-compatible endpoint.",
    uiVisible: true,
  },
  {
    key: "ollamaEndpoint",
    configField: "ollamaEndpoint",
    type: "string",
    default: "http://localhost:11434",
    description:
      "URL of the Ollama-compatible server used when the AI connection is the Ollama-compatible endpoint.",
    uiVisible: true,
  },
  {
    key: "ollamaModel",
    configField: "ollamaModel",
    type: "string",
    default: "llama3.2:latest",
    description:
      "The Ollama text model used for AI text operations when Ollama is selected.",
    uiVisible: true,
  },
  {
    key: "ollamaImageModel",
    configField: "ollamaImageModel",
    type: "string",
    default: "llama3.2-vision:latest",
    description:
      "The Ollama image model used for image creation when Ollama is selected.",
    uiVisible: true,
  },
  {
    key: "agentMarkdown.validation.enabled",
    configField: "agentMarkdownValidationEnabled",
    type: "boolean",
    default: true,
    description:
      "Show Markdown syntax problems (source: flow-markdown) in the Problems panel for every .md file in the workspace, e.g. ==highlight==, unclosed ::: panels, or unknown alert types.",
    uiVisible: true,
  },
  {
    key: "agentMarkdown.skillFolders",
    configField: "agentMarkdownSkillFolders",
    type: "string",
    default: ".opencode/skills",
    description:
      "Comma-separated workspace-relative folders where 'Add agent skill to repository' writes the bundled skills (flow-markdown, flow-presentation) as <name>/SKILL.md, teaching AI agents the editor's extended Markdown and editable decks. Leave empty to hide the skill suggestions.",
    uiVisible: true,
  },
  {
    key: "skills.sources",
    configField: "skillSources",
    type: "array",
    items: { type: "string" },
    default: [],
    markdownDescription:
      "Extra GitHub repositories to list in the Skills Library, one per entry as `[host/]owner/repo[/path][#branch]` (for example `acme/agent-skills` or `ghe.example.com/team/skills#release`). The folder defaults to `skills`. Put entries in workspace settings to share them with a team; workspace entries are ignored until the workspace is trusted.",
    uiVisible: false,
  },
  {
    key: "mermaidColorScheme",
    configField: "mermaidColorScheme",
    type: "string",
    default: "default",
    enum: [
      "default",
      "flow",
      "neutral",
      "forest",
      "minimal",
      "elegant",
      "contemporary",
      "blueprint",
    ],
    enumDescriptions: [
      "Mermaid's built-in light and dark colours (recommended)",
      "Colours derived from the Flow theme",
      "Mermaid's neutral (grayscale) colours",
      "Mermaid's forest (green) colours",
      "Minimal: flat monochrome ink on paper, thin lines",
      "Elegant: deep navy ink with a muted gold accent",
      "Contemporary: cool slate with an indigo accent",
      "Blueprint: technical-drawing blues, thin lines",
    ],
    description:
      "Colour scheme for Mermaid diagrams in the editor. Exports to PDF and Word always use the light default scheme.",
    uiVisible: true,
  },
  {
    key: "showSelectionToolbar",
    configField: "showSelectionToolbar",
    type: "boolean",
    default: true,
    markdownDescription:
      "**Selection Toolbar (Beta)**: Show a floating formatting toolbar when text is selected. Provides quick access to Bold, Italic, Highlight, and other formatting options.",
    uiVisible: true,
  },
  {
    key: "indexer.enabled",
    configField: "indexerEnabled",
    type: "boolean",
    default: true,
    markdownDescription:
      "**Knowledge graph**: Enable workspace file indexing for wikilinks, backlinks, and search. Requires reload after changing.",
    order: 48,
    uiVisible: true,
  },
  {
    key: "indexer.semantic.enabled",
    configField: "indexerSemanticEnabled",
    type: "boolean",
    default: false,
    markdownDescription:
      "**Semantic search**: Build a local vector index so agents can find notes by meaning. Downloads a 24 MB model once; the first build can take several minutes and uses up to 4 CPU cores. Off by default.",
    order: 48,
    uiVisible: true,
  },
  {
    key: "indexer.fullTextSearch",
    configField: "indexerFullTextSearch",
    type: "boolean",
    default: false,
    markdownDescription:
      "**Full-text search**: Indexes the text of .md, .csv and .txt files so search and agents can find words inside notes. Uses more memory and slows the first scan in large folders. Off by default.",
    order: 48,
    uiVisible: true,
  },
  {
    key: "indexer.indexedFileTypes",
    configField: "indexerIndexedFileTypes",
    type: "string",
    default:
      ".md, .markdown, .csv, .xlsx, .txt, .html, .htm, .drawio.svg, .bpmn, .dmn, .form, .ofk",
    markdownDescription:
      "Comma-separated file extensions to include in indexing. Split on commas and trim spaces; each extension should start with a dot.",
    order: 49,
    uiVisible: true,
  },
  {
    key: "indexer.skipHiddenFolders",
    configField: "indexerSkipHiddenFolders",
    type: "boolean",
    default: true,
    markdownDescription:
      "Skip all hidden folders during indexing and watcher updates. Hidden folders are names that start with a dot (for example `.git`, `.vscode`, or `.cache`).",
    order: 51,
    uiVisible: true,
  },
  {
    key: "developerMode",
    configField: "developerMode",
    type: "boolean",
    default: false,
    markdownDescription:
      "**Developer Mode**: Show detailed runtime errors in-editor and keep diagnostic logging enabled for troubleshooting.",
    order: 999,
    uiVisible: true,
  },
  {
    key: "spellCheck.enabled",
    configField: "spellCheckEnabled",
    type: "boolean",
    default: true,
    markdownDescription:
      "**Spell Check**: Enable inline spell checking with red wavy underlines. Misspellings in code blocks and YAML frontmatter are always ignored.",
    order: 60,
    uiVisible: true,
  },
  {
    key: "spellCheck.language",
    configField: "spellCheckLanguage",
    type: "string",
    default: "en-US",
    markdownDescription:
      "**Spell Check Language**: Dictionary locale (e.g. `en-US`). Only `en-US` is bundled in this release; other values fall back to `en-US`.",
    order: 61,
    uiVisible: true,
  },
  {
    key: "spellCheck.userDictionary",
    configField: "spellCheckUserDictionary",
    type: "array",
    default: [],
    items: { type: "string" },
    markdownDescription:
      "**User Dictionary**: Words that are never flagged as misspelled. Add words here to permanently suppress false positives (e.g. domain terms, proper nouns).",
    order: 62,
    uiVisible: true,
  },
  {
    key: "spellCheck.ignoreRules.camelCase",
    configField: "spellCheckIgnoreCamelCase",
    type: "boolean",
    default: true,
    markdownDescription:
      "**Ignore CamelCase Words**: Skip words like `CodeBlock` or `getSpeller` that contain a lowercase-to-uppercase transition.",
    order: 63,
    uiVisible: true,
  },
  {
    key: "spellCheck.ignoreRules.wordsWithDigits",
    configField: "spellCheckIgnoreWordsWithDigits",
    type: "boolean",
    default: true,
    markdownDescription:
      "**Ignore Words with Digits**: Skip words like `OAuth2` or `v1` that contain numbers.",
    order: 64,
    uiVisible: true,
  },
  {
    key: "spellCheck.ignoreRules.allCaps",
    configField: "spellCheckIgnoreAllCaps",
    type: "boolean",
    default: true,
    markdownDescription:
      "**Ignore ALL-CAPS Words**: Skip words like `README` or `HTTPS` that are fully uppercase.",
    order: 65,
    uiVisible: true,
  },
  {
    key: "autoUpdate.enabled",
    configField: "autoUpdateEnabled",
    type: "boolean",
    default: false,
    markdownDescription:
      "**Auto Update**: Automatically check GitHub Releases for new versions and silently install them in the background. Disabled by default because the VS Code Marketplace and Open VSX handle extension updates.",
    order: 90,
    uiVisible: false,
  },
  {
    key: "autoUpdate.checkFrequency",
    configField: "autoUpdateCheckFrequency",
    type: "string",
    default: "daily",
    enum: ["daily", "weekly"],
    enumDescriptions: [
      "Check once per day (recommended)",
      "Check once per week",
    ],
    markdownDescription:
      "**Update Check Frequency**: How often to check for a new version in the background when the Auto Update feature flag is enabled.",
    order: 91,
    uiVisible: false,
  },
  ...SHEET_SETTINGS,
];

import { FLOW_THEME_PRESETS } from "../../../shared/flowThemePresets";
import { MessageType } from "../../../shared/messageTypes";
import type { PageDef, SettingDef } from "../settingsPageTypes";

const THEME_OPTIONS: SettingDef["options"] = [
  { value: "flow", label: "Flow" },
  ...FLOW_THEME_PRESETS.map((preset) => ({
    value: preset.id,
    label: preset.name,
  })),
];

const FONT_OPTIONS: SettingDef["options"] = [
  { value: "Segoe UI", label: "Segoe UI" },
  { value: "Arial Nova", label: "Arial Nova" },
  { value: "Inter", label: "Inter" },
  { value: "Helvetica Neue", label: "Helvetica Neue" },
  { value: "Georgia", label: "Georgia" },
  { value: "Cambria", label: "Cambria" },
  { value: "Palatino Linotype", label: "Palatino Linotype" },
  { value: "Charter", label: "Charter" },
  { value: "Consolas", label: "Consolas" },
  { value: "Cascadia Code", label: "Cascadia Code" },
  { value: "Fira Code", label: "Fira Code" },
  { value: "IBM Plex Mono", label: "IBM Plex Mono" },
];

export const editorPage: PageDef = {
  id: "editor",
  label: "Editor",
  icon: "edit",
  title: "Editor",
  description: "Appearance, layout and editor behavior.",
  keywords: ["preferences", "general", "writing"],
  groups: [
    {
      title: "Appearance",
      items: [
        {
          key: "themePreset",
          label: "Theme",
          description:
            "Curated color palette, independent of VS Code. Flow keeps the original palette.",
          type: "select",
          options: THEME_OPTIONS,
        },
        {
          key: "theme",
          label: "Mode",
          description:
            "Daylight, Evening (dark UI with a light content page) or Night. The Flow theme never follows the VS Code theme.",
          type: "select",
          options: [
            { value: "light", label: "Daylight" },
            { value: "evening", label: "Evening" },
            { value: "dark", label: "Night" },
          ],
        },
        {
          key: "homePanelTheme",
          label: "Flow Home panel theme",
          description:
            "Flow Home sidebar: follow VS Code or use the Flow theme.",
          type: "select",
          conditionalOn: { key: "home.enabled", value: true },
          options: [
            { value: "vscode", label: "VS Code (default)" },
            { value: "flow", label: "Flow" },
          ],
        },
        {
          key: "editorZoomLevel",
          label: "Zoom level",
          description: "Scale the editor content (0.7× to 1.5×).",
          type: "slider",
          min: 0.7,
          max: 1.5,
          step: 0.05,
        },
        {
          key: "editorWidth",
          label: "Content width",
          description:
            "Maximum content width in pixels. Pick a reading width or drag for a custom one.",
          type: "slider",
          min: 600,
          max: 2560,
          step: 40,
          presets: [
            { value: 640, label: "Narrow" },
            { value: 720, label: "Default" },
            { value: 960, label: "Wide" },
            { value: 2560, label: "Full", from: 1920 },
          ],
        },
        {
          key: "pageMarginThreshold",
          label: "Wide page threshold",
          description:
            "Page width in pixels above which the wider page margins apply.",
          type: "slider",
          min: 400,
          max: 2560,
          step: 20,
        },
        {
          key: "pageMarginWideSide",
          label: "Wide page side margin",
          description: "Left and right margin in pixels for wide pages.",
          type: "slider",
          min: 16,
          max: 320,
          step: 8,
        },
        {
          key: "pageMarginWideTop",
          label: "Wide page top and bottom margin",
          description: "Top and bottom margin in pixels for wide pages.",
          type: "slider",
          min: 0,
          max: 320,
          step: 8,
        },
        {
          key: "showSelectionToolbar",
          label: "Selection toolbar",
          description:
            "Show a floating formatting toolbar when text is selected (beta).",
          type: "toggle",
        },
        {
          key: "table.fullWidth",
          label: "Full-width tables",
          description:
            "Stretch Markdown tables to the full editor width. Off keeps narrow tables compact.",
          type: "toggle",
        },
        {
          key: "mermaidColorScheme",
          label: "Mermaid colour scheme",
          description:
            "Colours of Mermaid diagrams in the editor. Exports always use the light default scheme.",
          type: "select",
          options: [
            { value: "default", label: "Default" },
            { value: "flow", label: "Flow" },
            { value: "neutral", label: "Neutral" },
            { value: "forest", label: "Forest" },
            { value: "minimal", label: "Minimal" },
            { value: "elegant", label: "Elegant" },
            { value: "contemporary", label: "Contemporary" },
            { value: "blueprint", label: "Blueprint" },
          ],
        },
      ],
    },
    {
      title: "Typography",
      items: [
        {
          key: "fontHeading",
          label: "Heading font",
          description: "Font used for headings (H1–H6) in the editor.",
          type: "select",
          options: FONT_OPTIONS,
        },
        {
          key: "fontBody",
          label: "Body font",
          description:
            "Font used for body text, UI elements, toolbars, and dialogs.",
          type: "select",
          options: FONT_OPTIONS,
        },
        {
          key: "fontCode",
          label: "Code font",
          description: "Font used for code blocks and inline code.",
          type: "select",
          options: FONT_OPTIONS,
        },
        {
          key: "codeBlockWrap",
          label: "Code block word wrap",
          description:
            "Wrap long code lines instead of scrolling horizontally.",
          type: "toggle",
        },
      ],
    },
    {
      title: "Behavior",
      items: [
        {
          key: "tocMaxDepth",
          label: "Table of contents depth",
          description: "Maximum heading level shown in the outline (1–6).",
          type: "slider",
          min: 1,
          max: 6,
          step: 1,
        },
        {
          key: "preserveHtmlComments",
          label: "Preserve HTML comments",
          description: "Keep HTML comments intact during editing and save.",
          type: "toggle",
        },
        {
          key: "markdown.collapseSoftLineBreaks",
          label: "Collapse soft line breaks",
          description:
            "Flow paragraph text instead of breaking at single newlines. The original newlines are preserved on save.",
          type: "toggle",
        },
        {
          key: "listIndentSpaces",
          label: "Nested list indentation",
          description:
            "Spaces per nested list level when saved. Choose 4 for editors that require four-space nesting.",
          type: "select",
          options: [
            { value: "2", label: "2 spaces" },
            { value: "4", label: "4 spaces" },
          ],
        },
        {
          key: "developerMode",
          label: "Debug mode",
          description: "Show detailed runtime errors and diagnostic logging.",
          type: "toggle",
        },
      ],
    },
    {
      title: "Wikilinks",
      items: [
        {
          key: "wikilinks.newNoteLocation",
          label: "New note location",
          description:
            "Where Create note creates a note from a broken wikilink.",
          type: "select",
          options: [
            { value: "sameFolder", label: "Same folder" },
            { value: "vaultRoot", label: "Workspace root" },
            { value: "customFolder", label: "Custom folder" },
          ],
        },
        {
          key: "wikilinks.newNoteFolder",
          label: "New note folder",
          description:
            "Workspace-relative folder used when New note location is Custom folder.",
          type: "text",
          placeholder: "notes",
          conditionalOn: {
            key: "wikilinks.newNoteLocation",
            value: "customFolder",
          },
        },
      ],
    },
    {
      title: "Compression",
      items: [
        {
          key: "compressTables",
          label: "Compress tables",
          description:
            "Minimize padding and alignment spacing in Markdown tables for token savings.",
          type: "toggle",
        },
        {
          key: "trimBlankLines",
          label: "Trim blank lines",
          description:
            "Collapse multiple blank lines outside code blocks to a single blank line.",
          type: "toggle",
        },
      ],
    },
    {
      title: "Review comments",
      items: [
        {
          key: "review.commentAuthor",
          label: "Review comment author",
          description:
            "Name written in new review comments (%% Name: comment %%). When empty, the composer asks once and saves your answer here.",
          type: "text",
          placeholder: "e.g. Dana",
        },
        {
          key: "review.commentAuthor.useGitName",
          label: "Use Git name",
          description:
            "Fill the review comment author from git config user.name in this workspace.",
          type: "action",
          actionLabel: "Use Git name",
          actionType: MessageType.SETTINGS_USE_GIT_NAME,
        },
      ],
    },
    {
      title: "Flow Sheets",
      items: [
        {
          key: "sheet.identity",
          label: "Sheet identity",
          description:
            "Your name for the Mine and Needs my decision presets. Leave empty to open on Team.",
          type: "text",
          placeholder: "e.g. Dana",
        },
        {
          key: "sheet.identity.useGitName",
          label: "Use Git name",
          description:
            "Fill the sheet identity from git config user.name in this workspace.",
          type: "action",
          actionLabel: "Use Git name",
          actionType: MessageType.SETTINGS_USE_GIT_NAME,
        },
      ],
    },
    {
      title: "PDF viewer",
      items: [
        {
          key: "pdf.preRenderPages",
          label: "Pages to pre-render",
          description:
            "Pages drawn ahead of the ones on screen while you scroll. Higher is smoother but uses more CPU and memory.",
          type: "slider",
          min: 1,
          max: 8,
          step: 1,
        },
      ],
    },
    {
      title: "Spell check",
      items: [
        {
          key: "spellCheck.enabled",
          label: "Enable spell check",
          description:
            "Show red wavy underlines under misspelled words. Code blocks and YAML frontmatter are always ignored.",
          type: "toggle",
        },
        {
          key: "spellCheck.language",
          label: "Language",
          description:
            "Dictionary language for spell checking. Only en-US is bundled in this release.",
          type: "select",
          options: [{ value: "en-US", label: "English (US)" }],
        },
      ],
    },
  ],
};

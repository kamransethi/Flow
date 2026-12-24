/**
 * Author: Flux Software
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 */

/**
 * @file codeBlockShikiWithUi.ts
 * @description Extends CodeBlockLowlight with a NodeView that renders the
 *   code inside the shared headerless embed card (ADR 0008): one surface, a
 *   toolbar overlaid top-right with the language select, Wrap, Copy and
 *   Turn into paragraph. This toolbar is the code block's only panel; the
 *   floating block properties card (`blockPropertiesCard.ts`) is for
 *   callouts. It also adds the one-line and Enter ways to type a fence
 *   (`codeFenceInput.ts`).
 *
 * CodeBlockLowlight inherits from @tiptap/extension-code-block, which provides:
 *   - markdownTokenName: 'code'  → @tiptap/markdown matches `code` tokens to this node
 *   - parseMarkdown              → converts marked tokens into codeBlock nodes
 *   - renderMarkdown             → serializes codeBlock nodes to fenced markdown
 *
 * tiptap-extension-code-block-shiki (CodeBlockShiki) is a standalone Node.create()
 * that lacks all three, causing code blocks to silently vanish on parse and save.
 */

import { CodeBlockLowlight } from "@tiptap/extension-code-block-lowlight";
import type { JSONContent, MarkdownRendererHelpers } from "@tiptap/core";
import type { createLowlight } from "lowlight";
import { MessageType } from "../../shared/messageTypes";
import { markdownFenceFor } from "../../shared/markdownCode";
import { postVsCodeMessage } from "../utils/vscodeApi";
import { codeBlockToParagraphsAt } from "../core/blockUnwrap";
import { commandIcon, commandLabel } from "../core/editorCommands";
import { createIconButton } from "../core/uiDomButtons";
import { createCombobox } from "../core/uiDomCombobox";
import { createEmbedCard } from "../core/uiDomEmbedCard";
import { setCodeBlockLanguage } from "./blockPropertiesModel";
import {
  convertLoneFenceOnEnter,
  oneLineFenceInputRule,
} from "./codeFenceInput";

/** Languages offered for a code block's language select. */
export const CODE_BLOCK_LANGUAGES: ReadonlyArray<{
  value: string;
  label: string;
}> = [
  // No language and the legacy `plaintext` fence are the same thing to the
  // reader; one option, saved as a bare fence.
  { value: "", label: "Plain text" },
  { value: "javascript", label: "JavaScript" },
  { value: "typescript", label: "TypeScript" },
  { value: "python", label: "Python" },
  { value: "bash", label: "Bash" },
  { value: "json", label: "JSON" },
  { value: "markdown", label: "Markdown" },
  { value: "css", label: "CSS" },
  { value: "html", label: "HTML" },
  { value: "sql", label: "SQL" },
  { value: "java", label: "Java" },
  { value: "go", label: "Go" },
  { value: "rust", label: "Rust" },
  { value: "mermaid", label: "Mermaid" },
  { value: "ofk", label: "OpenFlowKit" },
];

/** Display name for a language value; unknown values show as written. */
export function codeBlockLanguageLabel(language: string | null): string {
  const value = language ?? "";
  if (value === "plaintext") return "Plain text";
  return (
    CODE_BLOCK_LANGUAGES.find((lang) => lang.value === value)?.label ?? value
  );
}

/** The language list, plus the block's own language when it is not in it. */
function languageOptions(current: string) {
  const list = CODE_BLOCK_LANGUAGES.map((lang) => ({
    value: lang.value,
    label: lang.label,
  }));
  if (current && !list.some((o) => o.value === current)) {
    list.push({ value: current, label: current });
  }
  return list;
}

/** A legacy `plaintext` fence is the same choice as no language. */
function languageValue(language: string | null | undefined): string {
  return !language || language === "plaintext" ? "" : language;
}

/**
 * Keeps the block's toolbar on screen while its language select has focus.
 * The toolbar otherwise shows only on hover, and a hidden control cannot take
 * focus, so the keyboard path (`block.properties`) sets this first.
 */
const TOOLBAR_ENGAGED_CLASS = "code-block-ui-engaged";

/**
 * Move focus to the language select of the code block rendered as `dom`
 * (the `block.properties` command). False when `dom` is not a code block.
 */
export function focusCodeBlockLanguage(dom: HTMLElement): boolean {
  const input = dom.querySelector<HTMLInputElement>(
    ".code-block-ui-language input",
  );
  if (!input) return false;
  dom.classList.add(TOOLBAR_ENGAGED_CLASS);
  input.focus();
  input.select();
  return true;
}

/** The `codeBlockWrap` setting as the webview currently applies it. */
export function isCodeBlockWrapEnabled(): boolean {
  return document.documentElement.dataset.codeBlockWrap !== "disabled";
}

/**
 * Turn wrapping on or off for every code block and save the
 * `codeBlockWrap` setting. Wrapping is a view setting, not part of the
 * Markdown, so it is never per block.
 */
export function setCodeBlockWrap(enabled: boolean): void {
  document.documentElement.dataset.codeBlockWrap = enabled
    ? "enabled"
    : "disabled";
  syncAllWrapButtons(enabled);
  postVsCodeMessage({
    type: MessageType.UPDATE_SETTING,
    key: "codeBlockWrap",
    value: enabled,
  });
}

/**
 * Wrap state lives on `document.documentElement`, one attribute shared by
 * every code block, but each block renders its own button — refresh all of
 * them so aria-pressed never goes stale on blocks other than the one clicked.
 */
export function syncAllWrapButtons(wrappingEnabled: boolean): void {
  document
    .querySelectorAll<HTMLButtonElement>(".code-block-ui-wrap")
    .forEach((button) => {
      button.setAttribute("aria-pressed", String(wrappingEnabled));
    });
}

export async function copyTextToClipboard(text: string): Promise<void> {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  // Fallback for environments without Clipboard API
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "true");
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  document.body.appendChild(textarea);
  textarea.select();
  document.execCommand("copy");
  textarea.remove();
}

type Lowlight = ReturnType<typeof createLowlight>;

/**
 * The lowlight instance with auto-detection turned off. CodeBlockLowlight
 * calls `highlightAuto` for a block with no (or an unregistered) language,
 * which colours prose as if it were code. A block without a language is
 * plain text, so it gets one uncoloured text node instead.
 */
export function withoutAutoHighlight(lowlight: Lowlight): Lowlight {
  return {
    ...lowlight,
    highlightAuto: (value: string) => ({
      type: "root",
      children: [{ type: "text", value }],
      data: { language: undefined, relevance: 0 },
    }),
  };
}

export const CodeBlockWithUi = CodeBlockLowlight.extend({
  // A closed boundary for the gap cursor (review T-11): two adjacent code
  // blocks get a caret position between them, as Mermaid and other fenced
  // blocks already do.
  isolating: true,

  addInputRules() {
    return [...(this.parent?.() ?? []), oneLineFenceInputRule(this.type)];
  },

  addKeyboardShortcuts() {
    const parent = this.parent?.() ?? {};
    return {
      ...parent,
      // A paragraph holding only a fence (```, ```ts) becomes a code block.
      Enter: (props) =>
        convertLoneFenceOnEnter(this.editor, this.type) ||
        (parent.Enter?.(props) ?? false),
      // Inside a code block, the first Mod-a selects the block's text; when
      // that is already selected, fall through to select-all.
      "Mod-a": () => {
        const { selection } = this.editor.state;
        const { $from, $to } = selection;
        if ($from.parent.type.name !== this.name || !$from.sameParent($to)) {
          return false;
        }
        const start = $from.start();
        const end = $from.end();
        if (start === end) return false;
        if (selection.from === start && selection.to === end) return false;
        return this.editor.commands.setTextSelection({ from: start, to: end });
      },
    };
  },

  /**
   * Fix for a silent code-block drop bug triggered by @tiptap/markdown's
   * internal token re-processing.
   *
   * Root cause: when a fenced code block lives inside a list item that uses a
   * wide marker (e.g. `1.  ` = 4 chars), @tiptap/markdown strips the list
   * indentation from each child token but leaves 2 leading spaces on
   * `token.raw` (e.g. `"  ```bash\n  git...\n"`).
   * The base CodeBlock.parseMarkdown guard checks
   * `token.raw.startsWith("```")`, which returns false for the indented raw
   * string, so the handler returns `[]` (not handled), and the fallback also
   * has no `code` case → the code block is silently dropped from the editor.
   *
   * Fix: trim leading whitespace from `token.raw` before the fence-style
   * check. Everything else is identical to the upstream implementation.
   */

  parseMarkdown: (token: any, helpers: any) => {
    const trimmedRaw: string = (token.raw ?? "").trimStart();
    if (
      !trimmedRaw.startsWith("```") &&
      !trimmedRaw.startsWith("~~~") &&
      token.codeBlockStyle !== "indented"
    ) {
      return [];
    }
    return helpers.createNode(
      "codeBlock",
      { language: token.lang ?? null },
      token.text ? [helpers.createTextNode(token.text)] : [],
    );
  },

  renderMarkdown: (node: JSONContent, helpers: MarkdownRendererHelpers) => {
    const language = (node.attrs?.language as string | undefined) ?? "";
    const body = helpers.renderChildren(node.content ?? []);
    const fence = markdownFenceFor(body);
    return node.content
      ? `${fence}${language}\n${body}\n${fence}`
      : `${fence}${language}\n\n${fence}`;
  },

  addNodeView() {
    return ({ node, getPos, editor }: any) => {
      let currentNode = node;

      // Headerless embed card (ADR 0008): one surface, toolbar overlaid
      // top-right with the language select, Wrap, Copy and Turn into
      // paragraph. This is the block's only panel.
      const card = createEmbedCard({
        type: "code",
        label: "Code block",
        extraClass: "code-block-ui",
        copy: {
          label: "Copy code",
          getText: () => currentNode.textContent as string,
        },
      });
      const dom = card.root;
      const toolbar = card.toolbar;
      // An input in the toolbar must not become part of the editable text.
      card.root
        .querySelector<HTMLElement>(".ui-embed-card-chrome")
        ?.setAttribute("contenteditable", "false");

      let options = languageOptions(
        languageValue(currentNode.attrs.language as string | null),
      );
      const languageSelect = createCombobox({
        options,
        ariaLabel: "Language",
        placeholder: "Language",
        size: "sm",
        emptyText: "No matching language",
        className: "code-block-ui-language",
        onChange: (value) => {
          const pos = getPos();
          if (typeof pos !== "number") return;
          const tr = editor.state.tr;
          if (setCodeBlockLanguage(tr, pos, value || null)) {
            editor.view.dispatch(tr);
          }
        },
      });
      const languageInput = languageSelect.input;
      languageInput.dataset.role = "language";
      languageInput.addEventListener("blur", () =>
        dom.classList.remove(TOOLBAR_ENGAGED_CLASS),
      );
      // A click on the select picks up the whole value, as tabbing in does,
      // so typing replaces it instead of landing mid-word.
      let selectOnRelease = false;
      languageInput.addEventListener("mousedown", () => {
        selectOnRelease = document.activeElement !== languageInput;
      });
      languageInput.addEventListener("mouseup", (event) => {
        if (!selectOnRelease) return;
        selectOnRelease = false;
        event.preventDefault();
        languageInput.select();
      });
      // The popup's own Escape handler runs first and stops the event, so
      // this one only sees Escape while the list is closed.
      languageInput.addEventListener("keydown", (event) => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        editor.view.focus();
      });
      const showLanguage = (language: string | null): void => {
        const value = languageValue(language);
        const next = languageOptions(value);
        if (next.length !== options.length) {
          options = next;
          languageSelect.setOptions(options);
        }
        // Typing a search must not be overwritten by a transaction.
        if (document.activeElement !== languageInput) {
          languageSelect.setValue(value, codeBlockLanguageLabel(value));
        }
      };
      showLanguage((currentNode.attrs.language as string | null) ?? null);

      const wrapButton = createIconButton({
        icon: "word-wrap",
        label: "Toggle code block word wrap",
        size: "sm",
        pressed: isCodeBlockWrapEnabled(),
        extraClass: "ui-embed-card-action code-block-ui-wrap",
      });
      wrapButton.dataset.action = "wrap";

      // Copy is the card's own button (copy icon, Copied → check).
      const copyButton = toolbar.querySelector<HTMLButtonElement>(
        '[data-action="copy"]',
      );
      copyButton?.classList.add("code-block-ui-copy");

      const unwrapButton = createIconButton({
        icon: commandIcon("codeBlock.remove"),
        label: commandLabel("codeBlock.remove"),
        size: "sm",
        extraClass: "ui-embed-card-action code-block-ui-unwrap",
      });
      unwrapButton.dataset.action = "unwrap";
      toolbar.prepend(languageSelect.root, wrapButton);
      toolbar.append(unwrapButton);

      // Content area — lowlight decorations highlight inside this <code> element
      const pre = document.createElement("pre");
      pre.className = "code-block-highlighted code-block-ui-pre";

      const code = document.createElement("code");
      const language = (currentNode.attrs.language as string) || "";
      code.className = language ? `language-${language}` : "";
      pre.appendChild(code);
      card.body.appendChild(pre);

      wrapButton.addEventListener("click", () => {
        const next = !isCodeBlockWrapEnabled();
        setCodeBlockWrap(next);
        wrapButton.setAttribute("aria-pressed", String(next));
      });

      unwrapButton.addEventListener("click", () => {
        const pos = getPos();
        if (typeof pos !== "number") return;
        const tr = editor.state.tr;
        if (codeBlockToParagraphsAt(tr, pos)) {
          editor.view.dispatch(tr);
          editor.view.focus();
        }
      });

      // Prevent toolbar interactions from being swallowed by ProseMirror
      const stopPropagation = (event: Event) => {
        event.stopPropagation();
      };
      toolbar.addEventListener("click", stopPropagation);
      toolbar.addEventListener("mousedown", stopPropagation);

      return {
        dom,
        contentDOM: code,
        update: (updatedNode: any) => {
          if (updatedNode.type.name !== this.name) return false;
          currentNode = updatedNode;
          const nextLanguage = (updatedNode.attrs.language as string) || "";
          showLanguage(nextLanguage || null);
          code.className = nextLanguage ? `language-${nextLanguage}` : "";
          return true;
        },
        stopEvent: (event: Event) => {
          const target = event.target as HTMLElement | null;
          return Boolean(target?.closest(".ui-embed-card-chrome"));
        },
        // The toolbar ("Copied", aria-pressed) and the floating card's anchor
        // style change outside the code; only edits inside it are content.
        ignoreMutation: (mutation: MutationRecord | { type: "selection" }) => {
          if (mutation.type === "selection") return false;
          return !code.contains(mutation.target as globalThis.Node);
        },
        destroy: () => {
          languageSelect.destroy();
          card.destroy();
        },
      };
    };
  },
});

import type { TipTapPlugin } from "../core/tipTapPlugin";

export const plugin: TipTapPlugin = {
  name: "codeBlockWithUi",
  onSettings(message) {
    if (typeof message.codeBlockWrap === "boolean") {
      syncAllWrapButtons(message.codeBlockWrap);
    }
  },
  build(ctx) {
    return CodeBlockWithUi.configure({
      lowlight: withoutAutoHighlight(ctx.lowlight),
      // New fences save bare (```), never ```plaintext.
      defaultLanguage: null,
      enableTabIndentation: true,
      tabSize: 2,
      HTMLAttributes: {
        class: "code-block-highlighted",
      },
    });
  },
};

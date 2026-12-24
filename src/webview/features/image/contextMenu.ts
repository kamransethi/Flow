/**
 * Author: Flux Software
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 */

import type { Editor } from "@tiptap/core";
import { MessageType } from "../../../shared/messageTypes";
import type { ShortcutPlatform } from "../../../shared/editorCommandMeta";
import { showImageRenameDialog } from "./renameDialog";
import { showImageAskLoading } from "../../extensions/aiExplainExtension";
import { DialogSystem } from "../../core/dialogSystem";
import { getAiState } from "../../core/aiState";
import { currentPlatform } from "../../core/editorCommands";
import { imageAskAiSubmenu } from "../../core/askAiEntries";
import {
  actionMenuEntry,
  openContextMenu,
  type ContextMenuEntry,
  type ContextMenuHandle,
  type MenuAction,
} from "../../core/uiDomContextMenu";
import { clipboardEntries } from "../../core/contextMenuClipboard";

export type { MenuAction };

interface ImageContextMenuController {
  show: (
    x: number,
    y: number,
    img: HTMLImageElement,
    contextPos: number,
    isExternal: boolean,
  ) => void;
  hide: () => void;
  destroy: () => void;
}

interface HostApi {
  postMessage(message: unknown): void;
}

function asHostApi(api: unknown): HostApi | null {
  return api && typeof (api as HostApi).postMessage === "function"
    ? (api as HostApi)
    : null;
}

/** Last custom image question, persisted across dialog invocations. */
let lastCustomQuestion = "";

function getImagePath(img: HTMLImageElement | null): string {
  if (!img) return "";
  return img.getAttribute("data-markdown-src") || img.getAttribute("src") || "";
}

function withCacheBust(src: string, timestamp: number): string {
  try {
    const url = new URL(src);
    url.searchParams.set("t", String(timestamp));
    return url.toString();
  } catch {
    const cleaned = src.replace(/[?&]t=\d+/g, "");
    const separator = cleaned.includes("?") ? "&" : "?";
    return `${cleaned}${separator}t=${timestamp}`;
  }
}

/** "Show in Finder", "Show in File Explorer" or "Show in file manager". */
export function revealInOsLabel(
  platform: ShortcutPlatform = currentPlatform(),
): string {
  if (platform === "mac") return "Show in Finder";
  if (platform === "win") return "Show in File Explorer";
  return "Show in file manager";
}

function showCustomAskDialog(
  imageSrc: string,
  imageAlt: string,
  api: HostApi | null,
): void {
  const handle = DialogSystem.openForm({
    title: "Ask about image",
    size: "sm",
    primary: "Ask",
    fields: [
      {
        name: "question",
        label: "Question",
        type: "textarea",
        rows: 3,
        required: true,
        value: lastCustomQuestion,
        placeholder: "e.g., What does this diagram explain?",
      },
    ],
    onSubmit: ({ question }) => {
      const prompt = question.trim();
      if (!prompt) return;

      lastCustomQuestion = prompt;
      showImageAskLoading("custom");
      api?.postMessage({
        type: MessageType.IMAGE_ASK,
        action: "custom",
        imageSrc,
        imageAlt,
        customPrompt: prompt,
      });
    },
  });

  const textarea = handle.dialog.querySelector("textarea");
  textarea?.addEventListener("keydown", (e: KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handle.dialog.querySelector("form")?.requestSubmit();
    }
  });
}

function sendImageAsk(
  askAction: "explain" | "extractText",
  img: HTMLImageElement,
  api: HostApi | null,
): void {
  showImageAskLoading(askAction);
  api?.postMessage({
    type: MessageType.IMAGE_ASK,
    action: askAction,
    imageSrc: getImagePath(img),
    imageAlt: img.getAttribute("alt") || "",
  });
}

export function isExternalImage(src: string): boolean {
  return (
    src.startsWith("http://") ||
    src.startsWith("https://") ||
    src.startsWith("data:")
  );
}

function refreshImage(img: HTMLImageElement): void {
  const timestamp = Date.now();

  // Prefer refreshing the currently resolved image URI to avoid breaking
  // relative markdown paths (which require webview URI resolution).
  const currentSrc = img.getAttribute("src") || "";

  const wrapper = img.closest(".image-wrapper");
  wrapper?.classList.remove("image-missing");
  img.setAttribute("data-loading", "true");

  if (currentSrc) {
    img.src = withCacheBust(currentSrc, timestamp);
    return;
  }

  const markdownPath = getImagePath(img);
  const resolver = (
    window as unknown as {
      resolveImagePath?: (path: string) => Promise<string>;
    }
  ).resolveImagePath;
  if (markdownPath && typeof resolver === "function") {
    void resolver(markdownPath)
      .then((resolved) => {
        img.src = withCacheBust(resolved, timestamp);
      })
      .catch(() => {
        wrapper?.classList.add("image-missing");
        img.removeAttribute("data-loading");
      });
    return;
  }

  if (markdownPath) {
    img.src = withCacheBust(markdownPath, timestamp);
  }
}

/** Rename, replace, reset size and refresh: local images only. */
export function imageEditActions(
  editor: Editor,
  img: HTMLImageElement,
  vscodeApi: unknown,
): MenuAction[] {
  const api = asHostApi(vscodeApi);
  return [
    {
      id: "image.rename",
      label: "Rename",
      icon: "edit",
      run: () => {
        showImageRenameDialog(img, vscodeApi as HostApi);
        return true;
      },
    },
    {
      id: "image.replace",
      label: "Replace…",
      icon: "repo-push",
      run: () => {
        window._pendingImageReplaceTarget = img;
        api?.postMessage({ type: MessageType.BROWSE_LOCAL_FILE });
        return true;
      },
    },
    {
      id: "image.resetSize",
      label: "Revert to original size",
      icon: "discard",
      run: () =>
        editor.commands.updateAttributes("image", {
          width: null,
          height: null,
        }),
    },
    {
      id: "image.refresh",
      label: "Refresh",
      icon: "sync",
      run: () => {
        refreshImage(img);
        return true;
      },
    },
  ];
}

/** Show the file in the OS file manager or in the VS Code Explorer. */
export function imageRevealActions(
  img: HTMLImageElement,
  vscodeApi: unknown,
  platform?: ShortcutPlatform,
): MenuAction[] {
  const api = asHostApi(vscodeApi);
  const reveal = (type: string) => () => {
    const imagePath = getImagePath(img);
    if (!imagePath) return false;
    api?.postMessage({ type, imagePath });
    return true;
  };
  return [
    {
      id: "image.revealInOs",
      label: revealInOsLabel(platform),
      icon: "folder-opened",
      run: reveal(MessageType.REVEAL_IMAGE_IN_OS),
    },
    {
      id: "image.showInWorkspace",
      label: "Show in workspace",
      icon: "list-tree",
      run: reveal(MessageType.REVEAL_IMAGE_IN_EXPLORER),
    },
  ];
}

/**
 * Ask a question, explain, extract text. Works for local and external images.
 * Empty while vision AI is off (ADR 0016).
 */
export function imageAskActions(
  img: HTMLImageElement,
  vscodeApi: unknown,
): MenuAction[] {
  if (!getAiState().vision) return [];
  const api = asHostApi(vscodeApi);
  return [
    {
      id: "image.askQuestion",
      label: "Ask a question…",
      icon: "question",
      run: () => {
        showCustomAskDialog(
          getImagePath(img),
          img.getAttribute("alt") || "",
          api,
        );
        return true;
      },
    },
    {
      id: "image.explain",
      label: "Explain",
      icon: "comment-discussion",
      run: () => {
        sendImageAsk("explain", img, api);
        return true;
      },
    },
    {
      id: "image.extractText",
      label: "Extract text",
      icon: "file-text",
      run: () => {
        sendImageAsk("extractText", img, api);
        return true;
      },
    },
  ];
}

function imageDeleteAction(editor: Editor): MenuAction {
  return {
    id: "image.delete",
    label: "Delete",
    icon: "trash",
    danger: true,
    run: () => editor.chain().focus().deleteSelection().run(),
  };
}

/**
 * Every image action in menu order, for surfaces that show them as a list
 * (the selection bar): edit and reveal for local images, ask for all, then
 * Delete as the danger item.
 */
export function imageActions(
  editor: Editor,
  img: HTMLImageElement,
  vscodeApi: unknown,
  platform?: ShortcutPlatform,
): MenuAction[] {
  const external = isExternalImage(getImagePath(img));
  return [
    ...(external ? [] : imageEditActions(editor, img, vscodeApi)),
    ...(external ? [] : imageRevealActions(img, vscodeApi, platform)),
    ...imageAskActions(img, vscodeApi),
    imageDeleteAction(editor),
  ];
}

/** Entries of the image menu; external images offer no edit or reveal actions. */
export function imageMenuEntries(
  editor: Editor,
  img: HTMLImageElement,
  vscodeApi: unknown,
  external: boolean,
  platform?: ShortcutPlatform,
): ContextMenuEntry[] {
  const entries: ContextMenuEntry[] = [
    ...clipboardEntries(editor),
    { type: "separator" },
  ];

  if (!external) {
    entries.push(
      { type: "label", label: "Edit" },
      ...imageEditActions(editor, img, vscodeApi).map((a) =>
        actionMenuEntry(a),
      ),
      { type: "separator" },
      { type: "label", label: "Reveal" },
      ...imageRevealActions(img, vscodeApi, platform).map((a) =>
        actionMenuEntry(a),
      ),
      { type: "separator" },
    );
  }

  const ask = imageAskAiSubmenu(imageAskActions(img, vscodeApi));
  if (ask) entries.push(ask);
  entries.push(actionMenuEntry(imageDeleteAction(editor)));
  return entries;
}

export function createImageContextMenu(
  editor: Editor,
  vscodeApi: unknown,
): ImageContextMenuController {
  let open: ContextMenuHandle | null = null;

  const hide = () => {
    open?.close();
    open = null;
  };

  return {
    show(x, y, img, imagePos, external) {
      hide();
      const restoreContextSelection = () => {
        try {
          const safePos = Math.min(imagePos, editor.state.doc.content.size);
          editor.chain().focus().setNodeSelection(safePos).run();
        } catch {
          try {
            editor.view.focus();
          } catch {
            // ignore
          }
        }
      };
      open = openContextMenu(
        { x, y },
        imageMenuEntries(editor, img, vscodeApi, external),
        {
          label: "Image context menu",
          restoreFocus: restoreContextSelection,
          origin: editor.view.dom,
        },
      );
    },
    hide,
    destroy: hide,
  };
}

import { registerEditorFeature } from "../../core/featureRegistry";

registerEditorFeature("imageContextMenu", {
  onInit(editor, ctx) {
    const ctrl = createImageContextMenu(editor, ctx.vscode);
    ctx.setState({ ui: { imageContextMenuCtrl: ctrl } });
    return () => ctrl.destroy?.();
  },
});

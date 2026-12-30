/**
 * Author: Flux Software
 *
 * Licensed under the MIT License. See LICENSE file in the project root for details.
 */

/**
 * Custom Image Extension
 *
 * Extends TipTap's Image extension to support:
 * - data-placeholder-id for tracking images being saved
 * - base64 preview during upload
 * - Automatic URI resolution for relative paths
 * - Resize handles for image resizing
 * - Proper atomic node behavior for reliable selection/deletion
 */

import Image from "@tiptap/extension-image";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import type {
  JSONContent,
  MarkdownParseHelpers,
  MarkdownParseResult,
  MarkdownRendererHelpers,
  MarkdownToken,
  RenderContext,
} from "@tiptap/core";
import { createCustomImageMessagePlugin } from "./customImageMessagePlugin";
import { emitExtensionEvent } from "../core/extensionEventBus";
import { createButton, createIcon } from "../core/uiDomButtons";
import { getVscodeApi } from "../utils/vscodeApi";
import { escapeHtml } from "../utils/escapeHtml";
import { MessageType } from "../../shared/messageTypes";

const INDENT_PIXELS_PER_LEVEL = 30;
const INDENT_SPACES_PER_LEVEL = 4;
const MAX_INDENT_PIXELS = 240;

function isExternalImage(src: string): boolean {
  return (
    src.startsWith("http://") ||
    src.startsWith("https://") ||
    src.startsWith("data:")
  );
}

function getImageCacheBustTimestamp(markdownPath: string): number | null {
  const maybeMap = (window as any)?._imageCacheBust;
  if (!(maybeMap instanceof Map)) {
    return null;
  }

  const value = maybeMap.get(markdownPath);
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return null;
  }

  return value;
}

function applyCacheBust(src: string, timestamp: number | null): string {
  if (timestamp === null) {
    return src;
  }

  try {
    const url = new URL(src);
    url.searchParams.set("t", String(timestamp));
    return url.toString();
  } catch {
    // Fallback: avoid crashing on unexpected/relative URLs.
    const cleaned = src.replace(/[?&]t=\d+/g, "");
    const separator = cleaned.includes("?") ? "&" : "?";
    return `${cleaned}${separator}t=${timestamp}`;
  }
}

function computeIndentPixels(indentPrefix: unknown): number {
  if (typeof indentPrefix !== "string" || indentPrefix.length === 0) {
    return 0;
  }

  let spacesEquivalent = 0;

  for (const ch of indentPrefix) {
    if (ch === "\t") {
      spacesEquivalent += INDENT_SPACES_PER_LEVEL;
      continue;
    }
    if (ch === " ") {
      spacesEquivalent += 1;
    }
  }

  if (spacesEquivalent <= 0) {
    return 0;
  }

  const pixels =
    (spacesEquivalent / INDENT_SPACES_PER_LEVEL) * INDENT_PIXELS_PER_LEVEL;
  return Math.min(pixels, MAX_INDENT_PIXELS);
}

interface MissingCardActions {
  locate?: () => void;
  remove?: () => void;
}

/**
 * Missing-file state: a card with the `file-media` icon, the path and, when
 * handlers exist, Locate file and Remove. Hidden by CSS until the wrapper
 * gets `image-missing`.
 */
function buildMissingCard(
  path: string,
  actions: MissingCardActions,
): HTMLElement {
  const card = document.createElement("span");
  card.className = "image-missing-card";
  card.setAttribute("contenteditable", "false");

  const icon = createIcon("file-media", 16);
  icon.classList.add("image-missing-icon");
  card.appendChild(icon);

  const pathEl = document.createElement("span");
  pathEl.className = "image-missing-path";
  pathEl.textContent = path;
  pathEl.title = path;
  card.appendChild(pathEl);

  const buttons: HTMLButtonElement[] = [];
  if (actions.locate) {
    const locate = actions.locate;
    buttons.push(
      createButton({
        label: "Locate file",
        variant: "secondary",
        size: "sm",
        onClick: (e) => {
          e.preventDefault();
          locate();
        },
      }),
    );
  }
  if (actions.remove) {
    const remove = actions.remove;
    buttons.push(
      createButton({
        label: "Remove",
        variant: "danger",
        iconStart: "trash",
        size: "sm",
        onClick: (e) => {
          e.preventDefault();
          remove();
        },
      }),
    );
  }
  if (buttons.length > 0) {
    const actionsEl = document.createElement("span");
    actionsEl.className = "image-missing-actions";
    actionsEl.append(...buttons);
    card.appendChild(actionsEl);
  }
  return card;
}

const IMAGE_HREF_RE = /\.(png|jpe?g|gif|svg|webp|bmp|ico|avif|tiff?)$/i;
const EXTERNAL_HREF_RE = /^(https?:|mailto:|data:|blob:)/i;

/**
 * `![alt](path)` written inside a sentence for a local non-image file is
 * shown as a link, not a broken image. Standalone preview blocks never reach
 * the image parser (the linked-content paragraph handler claims them first).
 */
function isNonImageMarkdownImageHref(href: string): boolean {
  const clean = href.trim().split("#")[0].split("?")[0];
  if (!clean || clean.startsWith("//")) return false;
  if (EXTERNAL_HREF_RE.test(clean)) return false;
  return !IMAGE_HREF_RE.test(clean);
}

export const CustomImage = Image.extend({
  name: "image",

  parseMarkdown: (
    token: MarkdownToken,
    helpers: MarkdownParseHelpers,
  ): MarkdownParseResult => {
    const source = token as { href?: string; text?: string; title?: string };
    const href = typeof source.href === "string" ? source.href : "";
    const alt = typeof source.text === "string" ? source.text : "";
    if (isNonImageMarkdownImageHref(href)) {
      return helpers.applyMark("link", [helpers.createTextNode(alt || href)], {
        href,
        title: typeof source.title === "string" ? source.title : null,
        linkStyle: "image",
      });
    }
    return helpers.createNode("image", {
      src: token.href,
      title: token.title,
      alt: token.text,
    });
  },

  // Make images inline - allows consecutive images without phantom gaps
  // When inline, images live inside paragraphs like other inline content
  // This provides a clean, natural flow for consecutive images
  inline: true,

  // Make image an atomic node - it should be treated as a single unit
  // This ensures proper selection and deletion behavior
  // See: https://github.com/ueberdosis/tiptap/issues/1908
  atom: true,

  // Ensure images can be selected as node selections
  selectable: true,

  // Since inline is true, images belong to 'inline' group
  group: "inline",

  addProseMirrorPlugins() {
    return [
      // Disable default image paste handling to prevent double insertion
      // Our custom image drag-drop handler in imageDragDrop.ts handles all image pastes
      new Plugin({
        key: new PluginKey("customImagePaste"),
        props: {
          handlePaste: (_view, event) => {
            const clipboardData = event.clipboardData;
            if (!clipboardData) return false;

            // Check if clipboard contains image files or data
            const hasImageFile = Array.from(clipboardData.files).some((file) =>
              file.type.startsWith("image/"),
            );
            const hasImageData = Array.from(clipboardData.items).some((item) =>
              item.type.startsWith("image/"),
            );

            // If there are image files or data, let our custom handler deal with it
            // Return true to prevent TipTap's default image handling
            if (hasImageFile || hasImageData) {
              // Our imageDragDrop.ts handler will handle this
              return true;
            }

            // Not an image paste, let other handlers deal with it
            return false;
          },
        },
      }),
      createCustomImageMessagePlugin(this.editor),
    ];
  },

  addAttributes() {
    return {
      ...this.parent?.(),
      "data-placeholder-id": {
        default: null,
        parseHTML: (element) => element.getAttribute("data-placeholder-id"),
        renderHTML: (attributes) => {
          if (!attributes["data-placeholder-id"]) {
            return {};
          }
          return {
            "data-placeholder-id": attributes["data-placeholder-id"],
          };
        },
      },
      // Store original markdown src for proper serialization and export
      "markdown-src": {
        default: null,
        parseHTML: (element) => {
          // When parsing HTML, try to get the original markdown path
          return (
            element.getAttribute("data-markdown-src") ||
            element.getAttribute("src")
          );
        },
        renderHTML: (attributes) => {
          // Render as data-markdown-src for export
          if (attributes["markdown-src"]) {
            return {
              "data-markdown-src": attributes["markdown-src"],
            };
          }
          return {};
        },
      },
      // Preserve leading indentation for images that were originally indented in markdown.
      // This enables round-tripping markdown where images were intentionally aligned/indented.
      "indent-prefix": {
        default: null,
      },
      width: {
        default: null,
        parseHTML: (element) => element.getAttribute("width"),
        renderHTML: (attributes) => {
          if (!attributes.width) return {};
          return { width: attributes.width };
        },
      },
      height: {
        default: null,
        parseHTML: (element) => element.getAttribute("height"),
        renderHTML: (attributes) => {
          if (!attributes.height) return {};
          return { height: attributes.height };
        },
      },
    };
  },

  addNodeView() {
    return ({ node, HTMLAttributes, editor, getPos }) => {
      // Create wrapper to hold image and resize icon
      const wrapper = document.createElement("span");
      wrapper.className = "image-wrapper";

      const indentPixels = computeIndentPixels(node.attrs?.["indent-prefix"]);
      if (indentPixels > 0) {
        wrapper.style.marginLeft = `${indentPixels}px`;
        wrapper.style.maxWidth = `calc(100% - ${indentPixels}px)`;
      }

      const dom = document.createElement("img");
      dom.className = HTMLAttributes.class || "markdown-image";

      // Set alt text
      if (node.attrs.alt) {
        dom.alt = node.attrs.alt;
      }

      // Set placeholder ID if present
      if (node.attrs["data-placeholder-id"]) {
        dom.setAttribute(
          "data-placeholder-id",
          node.attrs["data-placeholder-id"],
        );
      }

      // Handle src - resolve if relative path. A pending upload serializes a
      // placeholder token in markdown-src but must keep showing its base64
      // preview until IMAGE_SAVED replaces it.
      const isPendingUpload = Boolean(node.attrs["data-placeholder-id"]);
      const originalSrc = isPendingUpload
        ? node.attrs.src
        : node.attrs["markdown-src"] || node.attrs.src;
      const src = node.attrs.src;
      const cacheBustTimestamp =
        typeof originalSrc === "string" && originalSrc.length > 0
          ? getImageCacheBustTimestamp(originalSrc)
          : null;

      // Always store the original markdown src for export functionality
      // This is critical for PDF/Word export to resolve local images
      dom.setAttribute("data-markdown-src", originalSrc);

      // Use markdown-src for resolution if available (it's the actual file path)
      // Otherwise fall back to src
      const pathToResolve = originalSrc || src;

      if (
        pathToResolve.startsWith("data:") ||
        pathToResolve.startsWith("http://") ||
        pathToResolve.startsWith("https://") ||
        pathToResolve.startsWith("vscode-webview://")
      ) {
        // Direct URLs, data URIs, or already resolved webview URIs
        dom.src = applyCacheBust(pathToResolve, cacheBustTimestamp);
      } else {
        // Relative path - needs resolution. The wrapper shows a neutral
        // skeleton until it loads; the alt text stays the real alt text.

        // Request resolution (needs vscode API access)
        // This will be done via a global function
        if ((window as any).resolveImagePath) {
          (window as any)
            .resolveImagePath(pathToResolve)
            .then((webviewUri: string) => {
              dom.src = applyCacheBust(webviewUri, cacheBustTimestamp);
              if (node.attrs.alt) {
                dom.alt = node.attrs.alt;
              }
            });
        } else {
          // Fallback: try using the relative path as-is
          dom.src = applyCacheBust(pathToResolve, cacheBustTimestamp);
        }
      }

      // Apply dimensions if present
      if (node.attrs.width) {
        dom.style.width = `${node.attrs.width}px`;
      }
      if (node.attrs.height) {
        dom.style.height = `${node.attrs.height}px`;
      }

      // Check if this is an external image
      const imageSrc = node.attrs["markdown-src"] || node.attrs.src;
      isExternalImage(imageSrc);

      // Track if image is loaded. An <img> without a src reports `complete`,
      // so a relative path still waiting for resolution counts as loading.
      let isImageLoaded = Boolean(dom.getAttribute("src")) && dom.complete;

      const setLoading = (loading: boolean) => {
        if (loading) {
          dom.setAttribute("data-loading", "true");
          wrapper.classList.add("image-loading");
          wrapper.setAttribute("aria-busy", "true");
        } else {
          dom.removeAttribute("data-loading");
          wrapper.classList.remove("image-loading");
          wrapper.removeAttribute("aria-busy");
        }
      };

      // Update loaded state when image loads; clear any missing state.
      // Not `once`: Refresh and Locate can load the same element again.
      dom.addEventListener("load", () => {
        isImageLoaded = true;
        setLoading(false);
        wrapper.classList.remove("image-missing");
      });
      if (!isImageLoaded) setLoading(true);

      // If the image fails to load (missing file / bad path), show the
      // missing-file card instead of the broken image.
      dom.addEventListener("error", () => {
        isImageLoaded = false;
        setLoading(false);
        wrapper.classList.add("image-missing");
        // Ensure screen readers get useful text
        dom.alt = node.attrs.alt || "Image not found";
      });

      // Append image as node view content
      wrapper.appendChild(dom);

      // Caption from the title: display only, never editable or serialized
      // (serialization reads node attrs in renderMarkdown).
      const title =
        typeof node.attrs.title === "string" ? node.attrs.title.trim() : "";
      if (title) {
        const caption = document.createElement("span");
        caption.className = "image-caption";
        caption.setAttribute("contenteditable", "false");
        caption.textContent = title;
        wrapper.appendChild(caption);
      }

      const hostApi = getVscodeApi();
      const missingCard = buildMissingCard(pathToResolve || "", {
        locate: hostApi
          ? () => {
              window._pendingImageReplaceTarget = dom;
              hostApi.postMessage({ type: MessageType.BROWSE_LOCAL_FILE });
            }
          : undefined,
        remove:
          typeof getPos === "function"
            ? () => {
                const pos = getPos();
                if (typeof pos !== "number") return;
                editor
                  .chain()
                  .focus()
                  .deleteRange({ from: pos, to: pos + node.nodeSize })
                  .run();
              }
            : undefined,
      });
      wrapper.appendChild(missingCard);

      // Double-click handler: open .drawio.svg files in the Draw.io extension
      wrapper.addEventListener("dblclick", (e: MouseEvent) => {
        if (e.target instanceof Node && missingCard.contains(e.target)) return;
        // Determine the markdown source path (most reliable) or fall back to src
        const markdownSrc = node.attrs["markdown-src"] as string | null;
        const rawSrc = markdownSrc || (node.attrs.src as string | null) || "";

        // Only handle local .drawio.svg files (not http:// or data: URLs)
        if (
          !rawSrc ||
          rawSrc.startsWith("http://") ||
          rawSrc.startsWith("https://") ||
          rawSrc.startsWith("data:")
        ) {
          return;
        }

        if (rawSrc.toLowerCase().endsWith(".drawio.svg")) {
          e.preventDefault();
          e.stopPropagation();
          emitExtensionEvent("image:open-drawio", { path: rawSrc });
          return;
        }

        // Any other local image opens in the OS's default viewer.
        e.preventDefault();
        e.stopPropagation();
        emitExtensionEvent("image:open-system-viewer", { path: rawSrc });
      });

      // Add resize handle
      const resizeHandle = document.createElement("div");
      resizeHandle.className = "image-resize-handle";
      wrapper.appendChild(resizeHandle);

      // Resize logic
      let isResizing = false;
      let startX = 0;
      let startWidth = 0;
      let aspectRatio = 0;

      const onMouseDown = (e: MouseEvent) => {
        isResizing = true;
        startX = e.clientX;
        startWidth = dom.clientWidth;
        aspectRatio =
          dom.naturalWidth / dom.naturalHeight ||
          dom.clientWidth / dom.clientHeight;

        document.addEventListener("mousemove", onMouseMove);
        document.addEventListener("mouseup", onMouseUp);
        e.preventDefault();
        e.stopPropagation();
      };

      const onMouseMove = (e: MouseEvent) => {
        if (!isResizing) return;

        const deltaX = e.clientX - startX;
        const newWidth = Math.max(20, startWidth + deltaX);
        const newHeight = newWidth / aspectRatio;

        dom.style.width = `${newWidth}px`;
        dom.style.height = `${newHeight}px`;
      };

      const onMouseUp = () => {
        if (!isResizing) return;
        isResizing = false;

        document.removeEventListener("mousemove", onMouseMove);
        document.removeEventListener("mouseup", onMouseUp);

        // Update node attributes
        const width = Math.round(dom.clientWidth);
        const height = Math.round(dom.clientHeight);

        editor.commands.updateAttributes("image", { width, height });
      };

      resizeHandle.addEventListener("mousedown", onMouseDown);

      // Hover state: add/remove image-menu-active class on the wrapper.
      // The class signals to CSS/contextual menus that this image is hovered.
      // This is independent of the overlay feature (which may be disabled).
      wrapper.addEventListener("mouseenter", () => {
        if (isImageLoaded) {
          wrapper.classList.add("image-menu-active");
        }
      });

      wrapper.addEventListener("mouseleave", () => {
        wrapper.classList.remove("image-menu-active");
      });

      // No need to setup image click handler - only icon opens modal
      return {
        dom: wrapper,
        // ProseMirror marks only the node view's root (the wrapper) as
        // selected; the focus ring in images.css is drawn on the <img>, so
        // mark both (review T-12: a selected image had no visible cue).
        selectNode: () => {
          wrapper.classList.add("ProseMirror-selectednode");
          dom.classList.add("ProseMirror-selectednode");
        },
        deselectNode: () => {
          wrapper.classList.remove("ProseMirror-selectednode");
          dom.classList.remove("ProseMirror-selectednode");
        },
        // Let the missing-file card's buttons receive their own clicks; a
        // click elsewhere on the card selects the image node as usual.
        stopEvent: (event: Event) =>
          event.target instanceof Element &&
          missingCard.contains(event.target) &&
          event.target.closest("button") !== null,
      };
    };
  },

  /**
   * Custom markdown serialization to use markdown-src instead of src
   * This ensures that when images are resized and the filename changes,
   * the markdown serialization uses the correct path with dimensions.
   */
  renderMarkdown: ((
    node: JSONContent,
    _helpers: MarkdownRendererHelpers,
    _context: RenderContext,
  ) => {
    const src = node.attrs?.["markdown-src"] || node.attrs?.src || "";
    const alt = node.attrs?.alt || "";
    const title = typeof node.attrs?.title === "string" ? node.attrs.title : "";
    const indentPrefix =
      typeof node.attrs?.["indent-prefix"] === "string"
        ? node.attrs["indent-prefix"]
        : "";
    const width = node.attrs?.width;
    const height = node.attrs?.height;
    const destination = typeof src === "string" ? src : "";
    const formattedDestination = /\s/.test(destination)
      ? `<${destination}>`
      : destination;

    // Use HTML img tag if width or height is present to preserve dimensions
    if (width || height) {
      const widthAttr = width ? ` width="${escapeHtml(String(width))}"` : "";
      const heightAttr = height
        ? ` height="${escapeHtml(String(height))}"`
        : "";
      const titleAttr = title ? ` title="${escapeHtml(title)}"` : "";
      return `${indentPrefix}<img src="${escapeHtml(destination)}" alt="${escapeHtml(alt)}"${titleAttr}${widthAttr}${heightAttr} />`;
    }

    // Use markdown-src if available (preserves original path with dimensions after resize)
    // Fall back to src if markdown-src is not set
    const altText = alt
      .replace(/\\/g, "\\\\")
      .replace(/\[/g, "\\[")
      .replace(/\]/g, "\\]");
    const formattedTitle = title
      ? ` "${title.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`
      : "";
    return `${indentPrefix}![${altText}](${formattedDestination}${formattedTitle})`;
  }) as unknown as (
    node: JSONContent,
    _helpers: MarkdownRendererHelpers,
    ctx: RenderContext,
  ) => string,
});

import type { TipTapPlugin } from "../core/tipTapPlugin";

export const plugin: TipTapPlugin = {
  name: "customImage",
  build(_ctx) {
    return CustomImage.configure({
      allowBase64: true,
      HTMLAttributes: {
        class: "markdown-image",
      },
    });
  },
};

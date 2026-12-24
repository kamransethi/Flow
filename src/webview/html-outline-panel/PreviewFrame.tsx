/**
 * Spec 158: the live preview. A `srcdoc` iframe with `sandbox="allow-scripts"`
 * (opaque origin: the page can't reach this webview or the VS Code API). The
 * host-built page carries the bridge (`htmlOutlinePreviewBridge`); this
 * component talks to it through `postToPreview` and keeps the scroll position
 * across reloads.
 */
import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import {
  isPreviewMessage,
  postToPreview,
} from "../../shared/htmlOutlinePreview";

export interface PreviewHandle {
  patch(changes: Array<{ id: number; text: string }>, force?: boolean): void;
  reveal(id: number, anchor: number): void;
  /** Moves the deck one slide back or forward. */
  step(dir: 1 | -1): void;
  /** Spec 163: slide editing and hover hints on or off. */
  mode(edit: boolean, hints: boolean): void;
}

interface Props {
  html: string;
  onSelect(id: number, fromEdit: boolean): void;
  /** Spec 163: typed text on the slide (raw `Text.data`). */
  onInput(id: number, text: string): void;
  /** Spec 163: the caret entered run `id` (-1: left the slide text). */
  onEditing(id: number): void;
  /** Spec 163: a key the slide forwards. */
  onKey(action: "save" | "undo" | "redo"): void;
  edit: boolean;
  hints: boolean;
  /** Called when a (re)loaded page is ready, to re-apply unsaved text. */
  onReady(): void;
  /** The slide on screen changed (`-1`: none). */
  onSlide(anchor: number): void;
}

function highlightColor(): string {
  const v = getComputedStyle(document.documentElement)
    .getPropertyValue("--color-focus")
    .trim();
  return v || "currentColor";
}

export const PreviewFrame = forwardRef<PreviewHandle, Props>(
  function PreviewFrame(props, ref) {
    const { html, edit, hints } = props;
    const frame = useRef<HTMLIFrameElement>(null);
    const ready = useRef(false);
    const scrollY = useRef(0);
    // The field to show once the page is ready (focus can come first).
    const lastReveal = useRef<{ id: number; anchor: number } | null>(null);
    const handlers = useRef(props);
    handlers.current = props;
    const modeRef = useRef({ edit, hints });
    modeRef.current = { edit, hints };
    const editing = useRef(-1);

    useEffect(() => {
      ready.current = false;
      editing.current = -1;
    }, [html]);

    useEffect(() => {
      const win = frame.current?.contentWindow;
      if (win && ready.current)
        postToPreview(win, { type: "mode", edit, hints });
    }, [edit, hints]);

    useEffect(() => {
      const onMessage = (e: MessageEvent) => {
        const win = frame.current?.contentWindow;
        if (!win || e.source !== win || !isPreviewMessage(e.data)) return;
        const m = e.data;
        if (m.type === "ready") {
          ready.current = true;
          postToPreview(win, {
            type: "init",
            highlight: highlightColor(),
            scrollY: scrollY.current,
            ...modeRef.current,
            hintColor: highlightColor(),
          });
          handlers.current.onReady();
          if (lastReveal.current) {
            postToPreview(win, { type: "reveal", ...lastReveal.current });
          }
        } else if (m.type === "select") {
          handlers.current.onSelect(m.id, m.fromEdit === true);
        } else if (m.type === "input") {
          handlers.current.onInput(m.id, m.text);
        } else if (m.type === "editing") {
          editing.current = m.id;
          handlers.current.onEditing(m.id);
        } else if (m.type === "key") {
          handlers.current.onKey(m.action);
        } else if (m.type === "scroll") {
          scrollY.current = m.y;
        } else if (m.type === "slide") {
          handlers.current.onSlide(m.anchor);
        }
      };
      window.addEventListener("message", onMessage);
      return () => window.removeEventListener("message", onMessage);
    }, []);

    useImperativeHandle(ref, () => ({
      patch(changes, force = false) {
        const win = frame.current?.contentWindow;
        // The run the caret is in keeps what was typed, unless `force`d
        // (a load that follows the panel's own undo / redo).
        const kept = force
          ? changes
          : changes.filter((c) => c.id !== editing.current);
        if (win && ready.current && kept.length > 0) {
          postToPreview(win, { type: "patch", changes: kept });
        }
      },
      mode(e, h) {
        const win = frame.current?.contentWindow;
        if (win && ready.current)
          postToPreview(win, { type: "mode", edit: e, hints: h });
      },
      reveal(id, anchor) {
        lastReveal.current = { id, anchor };
        const win = frame.current?.contentWindow;
        if (win && ready.current)
          postToPreview(win, { type: "reveal", id, anchor });
      },
      step(dir) {
        const win = frame.current?.contentWindow;
        if (win && ready.current) postToPreview(win, { type: "step", dir });
      },
    }));

    return (
      <div className="ho-preview">
        <iframe
          ref={frame}
          className="ho-preview-frame"
          title="Page preview"
          sandbox="allow-scripts"
          srcDoc={html}
        />
      </div>
    );
  },
);

/**
 * Mounts a live, editable IronCalc grid inside a spreadsheet block.
 *
 * Stock @ironcalc/workbook, no customization: the workbook arrives as
 * IronCalc's own binary format, is hydrated
 * by `Model.fromBytes`, and is handed straight to the `IronCalc` component.
 * All formatting the file carries — fills, fonts, borders, column widths,
 * merges, number formats, frozen panes — renders because IronCalc renders it,
 * not because anything here maps it.
 *
 * Saving: the component exposes no onChange callback, so edits are detected
 * through `Model.flushSendQueue()` — IronCalc's own outgoing-message queue
 * for its (unused here) collaboration protocol. Its resting/no-op value is
 * NOT an empty array — it is a stable non-empty "nothing to send" frame, so
 * `flushSendQueue().length > 0` is true even at rest and can never be used
 * as an idle signal (verified with a real wasm Model: an untouched workbook
 * returns a 1-byte frame on every poll, forever). Instead, the frame read
 * immediately after load — before any user interaction — is captured once as
 * the idle baseline; a poll only updates the dirty/saved status (so the
 * badge reflects unsaved edits promptly) — it never writes to disk itself.
 *
 * Persisting is deliberately NOT automatic: this block is never allowed to
 * write its sidecar .xlsx on its own timer. The only way `onSave` fires is
 * an explicit `flush()` call, which the host wires to the document's own
 * save action (Cmd+S / the Save command) via the external draft registry.
 * `destroy()` also captures once, as a last-chance guard against silently
 * discarding an edit when the block is torn down (e.g. the document is
 * closed) — not a periodic autosave.
 */

import { createRoot, type Root } from "react-dom/client";
import { IronCalc, Model, init } from "@ironcalc/workbook";
import { createInlineError } from "../../core/uiDomFields";

/** How often to check IronCalc's diff queue for user edits. */
const POLL_INTERVAL_MS = 1200;

export interface IronCalcEmbedOptions {
  /** Base64 IronCalc ic bytes of the workbook to show. */
  icBase64: string;
  /**
   * Called with fresh base64 ic bytes when a pending edit is explicitly
   * flushed (see `IronCalcEmbedHandle.flush()`) — never on a timer.
   */
  onSave: (icBase64: string) => void;
  /** Captures an in-memory draft as soon as the model first becomes dirty. */
  onDirty?: (icBase64: string) => void;
  /** False renders IronCalc's documented read-only mode (no toolbar, no edits). */
  canEdit?: boolean;
  /**
   * Reports local model state. Calling onSave only stages bytes in the
   * external draft registry, so this callback must not claim "saved" before
   * the host acknowledges the disk write. The container header owns the
   * authoritative saving/saved/error state.
   */
  onStatusChange?: (status: "dirty" | "saving" | "saved") => void;
}

export interface IronCalcEmbedHandle {
  /** Writes out pending edits immediately, if any. */
  flush(): void;
  /** Flushes, unmounts React and frees the wasm model. */
  destroy(): void;
}

let wasmInitPromise: Promise<void> | null = null;

/**
 * IronCalc's wasm binary is fetched once per webview, from the URI the
 * extension host injects (see MarkdownEditorProvider's FLOW_WASM_URI). A
 * webview cannot read files, so without that URI there is no engine and no
 * grid.
 */
function ensureWasmInitialised(): Promise<void> {
  if (!wasmInitPromise) {
    const wasmUri = window.FLOW_WASM_URI;
    if (!wasmUri) {
      return Promise.reject(
        new Error("FLOW_WASM_URI is not set — cannot load the IronCalc engine"),
      );
    }
    wasmInitPromise = (init as unknown as (input: string) => Promise<void>)(
      wasmUri,
    );
  }
  return wasmInitPromise;
}

export function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/**
 * `flushSendQueue()` returns a small numeric array/typed-array; this turns
 * it into a comparable primitive without assuming anything about what the
 * bytes mean.
 */
function frameSignature(frame: ArrayLike<number>): string {
  return Array.from(frame).join(",");
}

export function bytesToBase64(bytes: Uint8Array): string {
  // Chunked: String.fromCharCode(...bytes) blows the call stack on a
  // workbook of any real size.
  let binary = "";
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(binary);
}

/**
 * Mounts the grid into `container`. Returns synchronously — wasm init and the
 * React mount finish in the background, and `destroy()` is safe to call
 * before they do.
 */
export function mountIronCalcEmbed(
  container: HTMLElement,
  options: IronCalcEmbedOptions,
): IronCalcEmbedHandle {
  let model: Model | null = null;
  let root: Root | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;
  let dirty = false;
  let disposed = false;
  // Captured once, right after load, before any user interaction — see the
  // file header comment for why this (not an empty array) is "nothing new".
  let idleSignature = "";

  const save = () => {
    if (!model) return;
    try {
      options.onSave(bytesToBase64(model.toBytes()));
      options.onStatusChange?.("dirty");
    } catch (err) {
      console.error("[Flow] Could not serialize the spreadsheet:", err);
    }
  };

  // Polls only to keep the dirty badge accurate — it never saves. Actual
  // persistence happens exclusively through flush(), called from the
  // document's own explicit save action (see file header comment).
  const tick = () => {
    if (!model) return;
    let hasNewDiffs: boolean;
    try {
      hasNewDiffs = frameSignature(model.flushSendQueue()) !== idleSignature;
    } catch (err) {
      console.error("[Flow] IronCalc diff queue read failed:", err);
      return;
    }
    if (hasNewDiffs && !dirty) {
      dirty = true;
      options.onDirty?.(bytesToBase64(model.toBytes()));
      options.onStatusChange?.("dirty");
    }
  };

  ensureWasmInitialised()
    .then(() => {
      if (disposed) return;
      model = Model.fromBytes(base64ToBytes(options.icBase64), "en");
      // Drain the diffs hydration itself produced, then capture what the
      // queue reads as once truly idle — this model-specific baseline is
      // what later polls are compared against, not a hardcoded "empty".
      model.flushSendQueue();
      idleSignature = frameSignature(model.flushSendQueue());
      root = createRoot(container);
      root.render(
        <IronCalc
          model={model}
          canEdit={options.canEdit !== false}
          rootContainer={container}
        />,
      );
      timer = setInterval(tick, POLL_INTERVAL_MS);
    })
    .catch((err: unknown) => {
      if (disposed) return;
      console.error("[Flow] IronCalc embed failed to load:", err);
      container.replaceChildren(
        createInlineError({
          message: "The spreadsheet engine could not load",
          reason: "The in-place grid is unavailable in this window.",
          hint: "Use Open editor to edit this workbook.",
        }),
      );
    });

  return {
    flush() {
      if (!model) return;
      try {
        if (frameSignature(model.flushSendQueue()) !== idleSignature) {
          dirty = true;
        }
      } catch {
        /* fall through to the dirty check below */
      }
      if (dirty) {
        dirty = false;
        save();
      }
    },
    destroy() {
      disposed = true;
      if (timer) clearInterval(timer);
      timer = null;
      this.flush();
      // React must unmount before the model is freed — IronCalc reads the
      // model while tearing down.
      root?.unmount();
      root = null;
      model?.free();
      model = null;
    },
  };
}

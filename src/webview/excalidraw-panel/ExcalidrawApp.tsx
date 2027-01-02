/**
 * Drawing editor panel.
 *
 * Two modes (UX review P-22, 6.9 "Embeds"):
 *  - "block": opened from a drawing block in a note. The header has Cancel and
 *    Apply to note (typed EXCALIDRAW_PANEL_SAVE/CANCEL messages).
 *  - "file": a .excalidraw file opened as a custom editor. Scene changes are
 *    reported as DRAWING_DOCUMENT_CHANGED; VS Code shows the dirty dot and
 *    Cmd/Ctrl+S saves. A revert arrives as DRAWING_DOCUMENT_UPDATE and is
 *    applied in place. No Cancel / Apply.
 *
 * The theme follows the Flow theme pushed by the host; Excalidraw's own theme
 * toggle stays hidden.
 *
 * The <MainMenu> compound component is used to include only safe local items.
 * This app is airgapped — no outbound network requests are made.
 */

import React, {
  Component,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Excalidraw,
  FONT_FAMILY,
  MainMenu,
  serializeAsJSON,
  exportToSvg,
  convertToExcalidrawElements,
  CaptureUpdateAction,
} from "@excalidraw/excalidraw";
import type {
  ExcalidrawImperativeAPI,
  AppState,
  BinaryFiles,
  BinaryFileData,
} from "@excalidraw/excalidraw/types";
// ExcalidrawElement lives in the element/types subpath, not re-exported from
// the top-level types module — see @excalidraw/excalidraw's package.json exports map.
import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import { MessageType, postTypedMessage } from "../../shared/messageTypes";
import { contentThemeFor, toFlowThemeMode } from "../../shared/flowThemeHtml";
import {
  markContentScope,
  onFlowThemeChange,
  type FlowTheme,
} from "../shared/flowTheme";
import { PanelShell } from "../components/PanelShell";
import { PanelStatus } from "../components/PanelStatus";
import { Button } from "../components/Button";
import { splitPanelTitle } from "../shared/panelTitle";
import { formatShortcut } from "../utils/platform";
import { isSaveShortcut } from "../utils/shortcutKeys";
import { panelSaveTag } from "../core/panelSave";
import { applyProfessionalStyle } from "./professionalStyle";
import { redrawAtCurrentPixelRatio, watchDevicePixelRatio } from "./pixelRatio";

// ── Off-screen indicator types ────────────────────────────────────────────────

interface OffscreenEdges {
  top: boolean;
  right: boolean;
  bottom: boolean;
  left: boolean;
}

const NO_OFFSCREEN: OffscreenEdges = {
  top: false,
  right: false,
  bottom: false,
  left: false,
};

// ── Error boundary ────────────────────────────────────────────────────────────

interface ErrorBoundaryState {
  error: Error | null;
}

class ExcalidrawErrorBoundary extends Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <PanelStatus
          state="error"
          title="Drawing panel failed to load"
          description={this.state.error.message}
          action={{
            label: "Reload drawing",
            onClick: () => window.location.reload(),
          }}
        />
      );
    }
    return this.props.children;
  }
}

// ── Off-screen indicators ─────────────────────────────────────────────────────

/** Compute which edges have content beyond the current viewport. */
function computeOffscreen(
  elements: readonly ExcalidrawElement[],
  appState: AppState,
): OffscreenEdges {
  if (!elements.length) return NO_OFFSCREEN;

  // appState can be partially initialized during the first onChange call —
  // bail out safely rather than throwing on undefined zoom.value.
  const z = appState.zoom?.value;
  if (!z || z === 0) return NO_OFFSCREEN;
  if (!Number.isFinite(appState.scrollX) || !Number.isFinite(appState.scrollY))
    return NO_OFFSCREEN;

  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;

  for (const el of elements) {
    minX = Math.min(minX, el.x ?? 0);
    minY = Math.min(minY, el.y ?? 0);
    maxX = Math.max(maxX, (el.x ?? 0) + (el.width ?? 0));
    maxY = Math.max(maxY, (el.y ?? 0) + (el.height ?? 0));
  }

  const viewLeft = -appState.scrollX / z;
  const viewTop = -appState.scrollY / z;
  const viewRight = viewLeft + (appState.width ?? 0) / z;
  const viewBottom = viewTop + (appState.height ?? 0) / z;

  // Small threshold (8px in canvas coords) avoids flickering at boundary
  const THRESHOLD = 8 / z;

  return {
    top: minY < viewTop - THRESHOLD,
    right: maxX > viewRight + THRESHOLD,
    bottom: maxY > viewBottom + THRESHOLD,
    left: minX < viewLeft - THRESHOLD,
  };
}

// ── Offscreen indicator component ─────────────────────────────────────────────

function OffscreenIndicators({ edges }: { edges: OffscreenEdges }) {
  const any = edges.top || edges.right || edges.bottom || edges.left;
  if (!any) return null;

  return (
    <>
      {edges.top && (
        <div className="drawing-scroll-indicator drawing-scroll-indicator-top" />
      )}
      {edges.right && (
        <div className="drawing-scroll-indicator drawing-scroll-indicator-right" />
      )}
      {edges.bottom && (
        <div className="drawing-scroll-indicator drawing-scroll-indicator-bottom" />
      )}
      {edges.left && (
        <div className="drawing-scroll-indicator drawing-scroll-indicator-left" />
      )}
    </>
  );
}

// ── Main app ──────────────────────────────────────────────────────────────────

interface Props {
  snapshot: string;
  /**
   * Mermaid source to convert into the initial scene (spec 104 — "Convert to
   * Excalidraw Drawing"). When present, `snapshot` is ignored: the scene is
   * built by running @excalidraw/mermaid-to-excalidraw on this source
   * instead. Runs here (inside the drawing panel's own webview) rather than
   * the main editor webview specifically because this webview never loads
   * mermaid.min.js as a global — @excalidraw/mermaid-to-excalidraw needs its
   * own real `mermaid` module instance, not the shared one the main editor
   * uses for rendering ```mermaid blocks (see the `mermaid` shim scoping in
   * scripts/build-webview.js for why that collision matters).
   */
  mermaidSource?: string;
  requestId: string;
  theme: string;
  /** "file" for the .excalidraw custom editor; "block" (default) from a note. */
  mode?: "file" | "block";
}

/** Delay before a burst of scene changes is reported to the host. */
const CHANGE_REPORT_DELAY_MS = 200;

const EXCALIDRAW_DEFAULTS = {
  appState: {
    currentItemRoughness: 0,
    currentItemFontFamily: FONT_FAMILY.Nunito,
  },
};

type ExcalidrawInitialData = Record<string, unknown>;

export function parseSnapshot(snapshot: string): ExcalidrawInitialData {
  if (!snapshot.trim()) return EXCALIDRAW_DEFAULTS;
  try {
    const parsed = JSON.parse(snapshot);
    // The Flow theme owns light/dark; a theme stored in an older scene must
    // not override it.
    const storedAppState = { ...(parsed.appState ?? {}) };
    delete storedAppState.theme;
    return {
      ...parsed,
      appState: { ...EXCALIDRAW_DEFAULTS.appState, ...storedAppState },
    };
  } catch {
    return EXCALIDRAW_DEFAULTS;
  }
}

export function ExcalidrawApp({
  snapshot,
  mermaidSource,
  requestId,
  theme: initialTheme,
  mode = "block",
}: Props) {
  const [theme, setTheme] = useState<FlowTheme>(
    contentThemeFor(toFlowThemeMode(initialTheme)),
  );
  useEffect(() => onFlowThemeChange((change) => setTheme(change.content)), []);
  const canvasRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (canvasRef.current) markContentScope(canvasRef.current);
  }, []);
  const excalidrawAPIRef = useRef<ExcalidrawImperativeAPI | null>(null);
  // Excalidraw's element bitmaps keep the pixel ratio they were drawn at;
  // redraw them when it changes so text isn't stretched 1x (see pixelRatio.ts).
  useEffect(
    () =>
      watchDevicePixelRatio(() => {
        const api = excalidrawAPIRef.current;
        if (api) redrawAtCurrentPixelRatio(api);
      }),
    [],
  );
  const [offscreen, setOffscreen] = useState<OffscreenEdges>(NO_OFFSCREEN);
  const [applying, setApplying] = useState(false);
  const [applyError, setApplyError] = useState<string | null>(null);
  const applyingRef = useRef(false);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);

  const snapshotInitialData = useMemo(
    () => parseSnapshot(snapshot),
    [snapshot],
  );

  // Conversion state only applies when mermaidSource is provided — otherwise
  // we skip straight to "ready" with the parsed snapshot.
  const [conversion, setConversion] = useState<{
    status: "converting" | "ready" | "error";
    initialData: ExcalidrawInitialData;
    error?: string;
  }>(() =>
    mermaidSource?.trim()
      ? { status: "converting", initialData: EXCALIDRAW_DEFAULTS }
      : { status: "ready", initialData: snapshotInitialData },
  );

  useEffect(() => {
    if (!mermaidSource?.trim()) return;
    let cancelled = false;
    (async () => {
      try {
        const { parseMermaidToExcalidraw } =
          await import("@excalidraw/mermaid-to-excalidraw");
        const { elements, files } = await parseMermaidToExcalidraw(
          mermaidSource,
          { themeVariables: { fontSize: "20px" } },
        );
        if (cancelled) return;
        // parseMermaidToExcalidraw returns element *skeletons* — text is stored
        // as a `label` prop and arrows reference shapes via `start`/`end` ids.
        // They must go through convertToExcalidrawElements to become real
        // elements with bound text containers and arrow bindings; skipping this
        // step is what dropped the labels and left arrows unattached to shapes.
        const excalidrawElements = convertToExcalidrawElements(
          applyProfessionalStyle(elements, FONT_FAMILY.Nunito),
        );
        setConversion({
          status: "ready",
          initialData: {
            ...EXCALIDRAW_DEFAULTS,
            elements: excalidrawElements,
            files: files ?? {},
          },
        });
      } catch (err) {
        if (cancelled) return;
        const message =
          err instanceof Error ? err.message : "Unknown conversion error";
        setConversion({
          status: "error",
          initialData: EXCALIDRAW_DEFAULTS,
          error: message,
        });
      }
    })();
    return () => {
      cancelled = true;
    };
    // mermaidSource is only ever set once per panel instance (a fresh panel
    // is opened for each conversion) — intentionally not re-running this on
    // every render.
  }, []);

  const [conversionErrorDismissed, setConversionErrorDismissed] =
    useState(false);
  const initialData = conversion.initialData;

  // ── File mode: report scene changes; the first scene after a load or an
  // in-place update is the baseline, so opening a file never marks it dirty.
  const baselineRef = useRef<string | null>(null);
  const reportTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const reportScene = useCallback(() => {
    reportTimerRef.current = null;
    const api = excalidrawAPIRef.current;
    if (!api) return;
    const serialized = serializeAsJSON(
      api.getSceneElements(),
      api.getAppState(),
      api.getFiles(),
      "local",
    );
    if (baselineRef.current === null) {
      baselineRef.current = serialized;
      return;
    }
    if (serialized === baselineRef.current) return;
    baselineRef.current = serialized;
    postTypedMessage(MessageType.DRAWING_DOCUMENT_CHANGED, {
      snapshot: serialized,
    });
    setDirty(true);
  }, []);

  const handleFileSave = useCallback(() => {
    if (mode !== "file" || saving) return;
    if (reportTimerRef.current) {
      clearTimeout(reportTimerRef.current);
      reportScene();
    }
    setApplyError(null);
    setSaving(true);
    postTypedMessage(MessageType.DRAWING_DOCUMENT_SAVE, {});
  }, [mode, saving, reportScene]);

  useEffect(() => {
    if (mode !== "file") return;
    const onMessage = (event: MessageEvent) => {
      const msg = event.data as
        | { type?: string; snapshot?: unknown; ok?: unknown; error?: unknown }
        | undefined;
      if (msg?.type === MessageType.DRAWING_DOCUMENT_SAVED) {
        setSaving(false);
        if (msg.ok === false) {
          setApplyError(
            typeof msg.error === "string"
              ? msg.error
              : "The drawing could not be saved.",
          );
          return;
        }
        setApplyError(null);
        setDirty(false);
        return;
      }
      if (msg?.type !== MessageType.DRAWING_DOCUMENT_UPDATE) return;
      if (typeof msg.snapshot !== "string") return;
      const api = excalidrawAPIRef.current;
      if (!api) return;
      const next = parseSnapshot(msg.snapshot) as {
        elements?: readonly ExcalidrawElement[];
        appState?: Partial<AppState>;
        files?: BinaryFiles;
      };
      baselineRef.current = null;
      setDirty(false);
      if (next.files)
        api.addFiles(Object.values(next.files) as BinaryFileData[]);
      api.updateScene({
        elements: next.elements ?? [],
        appState: next.appState as AppState | undefined,
        captureUpdate: CaptureUpdateAction.NEVER,
      });
    };
    // Flush a pending change and save through the explicit host save path.
    const onKeyDown = (e: KeyboardEvent) => {
      if (!isSaveShortcut(e)) return;
      e.preventDefault();
      handleFileSave();
    };
    window.addEventListener("message", onMessage);
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.removeEventListener("message", onMessage);
      window.removeEventListener("keydown", onKeyDown, true);
      if (reportTimerRef.current) clearTimeout(reportTimerRef.current);
    };
  }, [mode, reportScene, handleFileSave]);

  const handleChange = useCallback(
    (
      elements: readonly ExcalidrawElement[],
      appState: AppState,
      _files: BinaryFiles,
    ) => {
      if (mode === "file") {
        if (reportTimerRef.current) clearTimeout(reportTimerRef.current);
        reportTimerRef.current = setTimeout(
          reportScene,
          CHANGE_REPORT_DELAY_MS,
        );
      }
      try {
        const next = computeOffscreen(elements, appState);
        setOffscreen((prev) => {
          if (
            prev.top === next.top &&
            prev.right === next.right &&
            prev.bottom === next.bottom &&
            prev.left === next.left
          ) {
            return prev;
          }
          return next;
        });
      } catch {
        // Non-fatal — partially-initialized appState during mount; skip this tick
      }
    },
    [mode, reportScene],
  );

  const handleSave = useCallback(async () => {
    const api = excalidrawAPIRef.current;
    if (!api || applyingRef.current) return;
    applyingRef.current = true;
    setApplying(true);
    setApplyError(null);
    try {
      const elements = api.getSceneElements();
      const appState = api.getAppState();
      const files = api.getFiles();

      const serialized = serializeAsJSON(elements, appState, files, "local");

      // Generate SVG preview and embed it in the snapshot so it survives round-trips
      // through the markdown file and renders immediately on next open.
      let svgString: string | undefined;
      let snapshotWithPreview = serialized;
      try {
        const svgEl = await exportToSvg({ elements, appState, files });
        svgString = new XMLSerializer().serializeToString(svgEl);
        // Embed into the JSON blob so the TipTap node view can extract it on load
        const parsed = JSON.parse(serialized);
        parsed.__svgPreview = svgString;
        snapshotWithPreview = JSON.stringify(parsed);
      } catch {
        // Non-fatal — preview will fall back to placeholder
      }

      postTypedMessage(MessageType.EXCALIDRAW_PANEL_SAVE, {
        requestId,
        snapshot: snapshotWithPreview,
        ...(svgString !== undefined ? { svg: svgString } : {}),
      });
    } finally {
      applyingRef.current = false;
      setApplying(false);
    }
  }, [requestId]);

  const handleCancel = useCallback(() => {
    postTypedMessage(MessageType.EXCALIDRAW_PANEL_CANCEL, {});
  }, []);

  useEffect(() => {
    if (mode !== "block") return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (!isSaveShortcut(e)) return;
      e.preventDefault();
      void handleSave();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [mode, handleSave]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const msg = event.data as
        { type?: string; ok?: unknown; error?: unknown } | undefined;
      if (msg?.type !== MessageType.EXCALIDRAW_PANEL_SAVE_RESULT) return;
      if (msg.ok === true) {
        setApplyError(null);
        return;
      }
      setApplyError(
        typeof msg.error === "string"
          ? msg.error
          : "The drawing could not be applied. Nothing was saved.",
      );
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  const { title, fileName } = splitPanelTitle(document.title, "Drawing");
  const status =
    conversion.status === "converting" ? (
      <PanelStatus
        state="loading"
        title="Converting Mermaid diagram to a drawing…"
      />
    ) : conversion.status === "error" && !conversionErrorDismissed ? (
      <PanelStatus
        state="error"
        title="Couldn’t convert this diagram"
        description={`${conversion.error}. The original Mermaid source is unchanged.`}
        action={{
          label: "Continue with an empty drawing",
          onClick: () => setConversionErrorDismissed(true),
        }}
      />
    ) : applyError ? (
      <PanelStatus
        state="error"
        title="The drawing was not saved"
        description={applyError}
        action={{
          label: "Dismiss",
          onClick: () => setApplyError(null),
        }}
      />
    ) : null;

  return (
    <ExcalidrawErrorBoundary>
      <div className="drawing-panel-root">
        <PanelShell
          title={title}
          fileName={fileName}
          mark="pen-nib"
          tag={
            mode === "file"
              ? panelSaveTag(dirty ? "dirty" : "clean")
              : undefined
          }
          label={`${title} \u00b7 ${mode === "file" ? "External" : "Inline"}`}
          status={status}
          items={
            mode === "block"
              ? [
                  {
                    id: "note.cancel",
                    slot: "actions",
                    tier: "standard",
                    rank: 100,
                    menuGroup: "Note",
                    label: "Cancel",
                    content: (
                      <Button variant="ghost" onClick={handleCancel}>
                        Cancel
                      </Button>
                    ),
                  },
                  {
                    id: "note.apply",
                    slot: "actions",
                    tier: "commit",
                    menuGroup: "Note",
                    label: "Apply to note",
                    icon: "check",
                    content: (
                      <Button
                        variant="primary"
                        onClick={handleSave}
                        loading={applying}
                        disabled={applying}
                        disabledReason={
                          applying
                            ? "Applying the drawing to the note"
                            : undefined
                        }
                      >
                        Apply to note
                      </Button>
                    ),
                  },
                ]
              : [
                  {
                    id: "file.save",
                    slot: "actions",
                    tier: "commit",
                    menuGroup: "File",
                    label: "Save",
                    icon: "save",
                    shortcut: formatShortcut({ mod: true, key: "S" }),
                    content: (
                      <Button
                        variant="primary"
                        onClick={handleFileSave}
                        loading={saving}
                        disabled={saving || !dirty}
                        disabledReason={
                          saving ? "Saving the drawing" : "No unsaved changes"
                        }
                        title={`Save (${formatShortcut({ mod: true, key: "S" })})`}
                      >
                        Save
                      </Button>
                    ),
                  },
                ]
          }
        >
          <div className="drawing-panel-canvas" ref={canvasRef}>
            {conversion.status !== "converting" && (
              <Excalidraw
                initialData={initialData}
                excalidrawAPI={(api) => {
                  excalidrawAPIRef.current = api;
                }}
                onChange={handleChange}
                theme={theme}
                UIOptions={{ canvasActions: { toggleTheme: false } }}
              >
                {/*
                 * Explicit menu — only local/safe items included.
                 * Omitted: Socials (GitHub/Twitter/Discord), Help (external links),
                 * SaveToActiveFile, LoadScene — none appropriate for an airgapped app.
                 */}
                <MainMenu>
                  <MainMenu.DefaultItems.SaveAsImage />
                  <MainMenu.DefaultItems.CommandPalette />
                  <MainMenu.DefaultItems.SearchMenu />
                  <MainMenu.DefaultItems.ChangeCanvasBackground />
                  <MainMenu.DefaultItems.ClearCanvas />
                </MainMenu>
              </Excalidraw>
            )}
            <OffscreenIndicators edges={offscreen} />
          </div>
        </PanelShell>
      </div>
    </ExcalidrawErrorBoundary>
  );
}

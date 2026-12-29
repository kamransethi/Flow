/**
 * BPMN editor panel adapter (spec 196). The engine-generic panel core lives in
 * `src/webview/core/modelerPanel.ts`; this file supplies the bpmn-js modeler,
 * BPMN toolbar, header controls and context menu.
 */
import { useCallback, useRef, type MouseEvent as ReactMouseEvent } from "react";
import { IconButton } from "../components/IconButton";
import { ZOOM_LABELS } from "../core/panelZoom";
import { formatShortcut } from "../utils/platform";
import {
  openContextMenu,
  type ContextMenuHandle,
} from "../core/uiDomContextMenu";
import {
  MODELER_LOADING_REASON,
  type ModelerPanelMode,
} from "../core/modelerPanel";
import { ModelerPanel } from "../components/ModelerPanel";
import { DIAGRAM_FORMATS } from "../../shared/diagramRegistry.generated";
import type { ModelerLike } from "../core/modelerPanelSync";
import { BpmnToolbar, type BpmnToolbarHandle } from "./BpmnToolbar";
import {
  buildBpmnContextMenu,
  keepsNativeContextMenu,
} from "./bpmnContextMenu";
import {
  EMPTY_TOOLBAR_STATE,
  actionFit,
  actionSearch,
  actionToggleGrid,
  actionZoomReset,
  actionZoomStep,
  bpmnService,
  readBpmnColorPresets,
  type BpmnCanvasLike,
  type BpmnElementRegistryLike,
  type BpmnSelectionLike,
  type BpmnToolbarState,
} from "./bpmnEditorControls";
import { flowLinkDescriptor, type BpmnElementLike } from "./bpmnLinks";
import { flowBpmnModule, isLabelElement } from "./bpmnResize";

export type BpmnPanelMode = ModelerPanelMode;

export type CreateBpmnModeler = (
  container: HTMLElement,
) => Promise<ModelerLike>;

const defaultCreateModeler: CreateBpmnModeler = async (container) => {
  const BpmnModeler = (await import("bpmn-js/lib/Modeler")).default;
  const modeler = new BpmnModeler({
    container,
    additionalModules: [flowBpmnModule],
    moddleExtensions: { flow: flowLinkDescriptor },
  });
  return modeler as unknown as ModelerLike;
};

interface Props {
  content: string;
  requestId: string;
  mode: BpmnPanelMode;
  post: (message: unknown) => void;
  /** Injected in tests; defaults to the bpmn-js Modeler. */
  createModeler?: CreateBpmnModeler;
}

function ownerOfLabel(element: BpmnElementLike): BpmnElementLike {
  return isLabelElement(element) && element.labelTarget
    ? element.labelTarget
    : element;
}

function elementAtPointer(
  modeler: ModelerLike,
  target: EventTarget | null,
): BpmnElementLike | null {
  const raw = target as Element | null;
  const host =
    raw && typeof raw.closest === "function"
      ? raw.closest<HTMLElement>(".djs-element[data-element-id]")
      : null;
  const id = host?.getAttribute("data-element-id");
  if (!id) return null;
  const registry = bpmnService<BpmnElementRegistryLike>(
    modeler,
    "elementRegistry",
  );
  const element = registry?.get(id);
  return element ? ownerOfLabel(element) : null;
}

const BPMN_FORMAT = DIAGRAM_FORMATS.find((format) => format.id === "bpmn");
const BPMN_MODELER =
  BPMN_FORMAT && "modeler" in BPMN_FORMAT ? BPMN_FORMAT.modeler : undefined;

const BPMN_MESSAGES = {
  createFailed: "The BPMN editor could not start",
  openBlockHint: "Cancel, then fix the BPMN source in the note.",
  openFileHint:
    "Fix the XML in a text editor (Reopen Editor With… Text Editor).",
};

export function BpmnApp({
  content,
  requestId,
  mode,
  post,
  createModeler = defaultCreateModeler,
}: Props) {
  const toolbarRef = useRef<BpmnToolbarHandle>(null);
  const contextMenuRef = useRef<ContextMenuHandle | null>(null);

  const closeContextMenu = useCallback(() => {
    contextMenuRef.current?.close();
    contextMenuRef.current = null;
  }, []);

  const handleContextMenu = useCallback(
    (event: ReactMouseEvent<HTMLDivElement>, modeler: ModelerLike) => {
      if (keepsNativeContextMenu(event.target as EventTarget | null)) return;
      event.preventDefault();
      const target = elementAtPointer(modeler, event.target);
      const selectionService = bpmnService<BpmnSelectionLike>(
        modeler,
        "selection",
      );
      const current = selectionService?.get() ?? [];
      let selection: BpmnElementLike[];
      if (target) {
        const inSelection = current.some((element) => element.id === target.id);
        if (inSelection && current.length > 1) {
          selection = current;
        } else {
          if (!(inSelection && current.length === 1)) {
            selectionService?.select?.([target]);
          }
          selection = [target];
        }
      } else {
        selection = current;
      }
      const model = buildBpmnContextMenu({
        modeler,
        target,
        selection,
        presets: readBpmnColorPresets(),
        point: { x: event.clientX, y: event.clientY },
        post,
        openPopover: (kind) => {
          if (kind === "size") toolbarRef.current?.openSize();
          else toolbarRef.current?.openLink();
        },
      });
      closeContextMenu();
      contextMenuRef.current = openContextMenu(
        { x: event.clientX, y: event.clientY },
        model.entries,
        {
          label: model.label,
          origin: event.target instanceof Element ? event.target : null,
          restoreFocus: () =>
            bpmnService<BpmnCanvasLike>(modeler, "canvas")?.focus?.(),
          onClose: () => {
            contextMenuRef.current = null;
          },
        },
      );
    },
    [post, closeContextMenu],
  );

  const header = useCallback(
    ({
      modeler,
      toolbarState,
    }: {
      modeler: ModelerLike | null;
      toolbarState: BpmnToolbarState;
    }) => ({
      items: [
        {
          id: "bpmn.grid",
          slot: "primary" as const,
          tier: "standard" as const,
          rank: 10,
          menuGroup: "View",
          label: "Grid snapping",
          icon: "grid-four",
          checked: () => toolbarState.gridActive,
          content: (
            <IconButton
              size="sm"
              icon="grid-four"
              label={`Grid snapping — hold ${formatShortcut({ mod: true, key: "Drag" })} to bypass`}
              pressed={toolbarState.gridActive}
              disabled={!toolbarState.ready}
              disabledReason={MODELER_LOADING_REASON}
              onClick={() => modeler && actionToggleGrid(modeler)}
            />
          ),
        },
        {
          id: "bpmn.search",
          slot: "primary" as const,
          tier: "standard" as const,
          rank: 20,
          menuGroup: "View",
          label: "Search diagram",
          icon: "search",
          content: (
            <IconButton
              size="sm"
              icon="search"
              label={`Search diagram (${formatShortcut({ mod: true, key: "F" })})`}
              disabled={!toolbarState.ready}
              disabledReason={MODELER_LOADING_REASON}
              onClick={(event) => {
                event.stopPropagation();
                if (modeler) actionSearch(modeler);
              }}
            />
          ),
        },
        {
          id: "zoom.out",
          slot: "zoom" as const,
          tier: "essential" as const,
          unit: "zoom",
          rank: 20,
          menuGroup: "Zoom",
          label: ZOOM_LABELS.zoomOut,
          icon: "zoom-out",
          compact: "hide" as const,
          content: (
            <IconButton
              size="sm"
              icon="zoom-out"
              label={ZOOM_LABELS.zoomOut}
              disabled={!toolbarState.ready}
              disabledReason={MODELER_LOADING_REASON}
              onClick={() => modeler && actionZoomStep(modeler, -1)}
            />
          ),
        },
        {
          id: "zoom.readout",
          slot: "zoom" as const,
          tier: "essential" as const,
          unit: "zoom",
          rank: 20,
          menuGroup: "Zoom",
          label: "Reset zoom to 100%",
          compact: "min" as const,
          content: (
            <button
              type="button"
              className="bpmn-toolbar-zoom"
              aria-label={`Reset zoom to 100%, current ${toolbarState.zoomPercent}%`}
              title={ZOOM_LABELS.reset}
              disabled={!toolbarState.ready}
              onClick={() => modeler && actionZoomReset(modeler)}
            >
              {toolbarState.zoomPercent}%
            </button>
          ),
        },
        {
          id: "zoom.in",
          slot: "zoom" as const,
          tier: "essential" as const,
          unit: "zoom",
          rank: 20,
          menuGroup: "Zoom",
          label: ZOOM_LABELS.zoomIn,
          icon: "zoom-in",
          compact: "hide" as const,
          content: (
            <IconButton
              size="sm"
              icon="zoom-in"
              label={ZOOM_LABELS.zoomIn}
              disabled={!toolbarState.ready}
              disabledReason={MODELER_LOADING_REASON}
              onClick={() => modeler && actionZoomStep(modeler, 1)}
            />
          ),
        },
        {
          id: "fit",
          slot: "fit" as const,
          tier: "standard" as const,
          rank: 25,
          menuGroup: "Zoom",
          label: ZOOM_LABELS.fit,
          icon: "fit",
          content: (
            <IconButton
              size="sm"
              icon="fit"
              label={ZOOM_LABELS.fit}
              disabled={!toolbarState.ready}
              disabledReason={MODELER_LOADING_REASON}
              onClick={() => modeler && actionFit(modeler)}
            />
          ),
        },
      ],
    }),
    [],
  );

  return (
    <ModelerPanel<ModelerLike, BpmnToolbarState>
      format="bpmn"
      content={content}
      requestId={requestId}
      mode={mode}
      post={post}
      createModeler={createModeler}
      titleLabel={BPMN_MODELER?.titleLabel ?? "BPMN process"}
      mark="graph"
      emptyToolbarState={EMPTY_TOOLBAR_STATE}
      messages={BPMN_MESSAGES}
      header={header}
      onResetUi={closeContextMenu}
      onContextMenu={handleContextMenu}
      toolbar={({ modeler, revision, post: send, onToolbarState }) => (
        <BpmnToolbar
          ref={toolbarRef}
          modeler={modeler}
          revision={revision}
          post={send}
          onToolbarState={onToolbarState}
        />
      )}
    />
  );
}

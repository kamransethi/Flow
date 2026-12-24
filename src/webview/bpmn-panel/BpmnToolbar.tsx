/**
 * Flow toolbar for the BPMN panel: canvas controls, arrange actions, color,
 * size and element link popovers. All edits go through bpmn-js commands.
 */
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";
import { Button } from "../components/Button";
import { IconButton } from "../components/IconButton";
import { Popover } from "../components/Popover";
import type { BpmnModelerLike } from "./bpmnDocumentSync";
import {
  EMPTY_TOOLBAR_STATE,
  actionAlign,
  actionColor,
  actionDistribute,
  actionLink,
  actionMoveToOrigin,
  actionRedo,
  actionResize,
  actionSpaceEvenly,
  actionUndo,
  bpmnService,
  readBpmnColorPresets,
  readToolbarState,
  type BpmnLinkInfo,
  type BpmnOverlaysLike,
  type BpmnToolbarState,
} from "./bpmnEditorControls";
import { postElementLink, validateLinkHref } from "./bpmnLinks";
import type { ResizeConstraints } from "./bpmnResize";
import { formatShortcut } from "../utils/platform";
import { modelerDisabledReason } from "../core/modelerPanel";

type PopoverKind = "color" | "size" | "link" | null;

interface Props {
  modeler: BpmnModelerLike | null;
  revision: number;
  post: (message: unknown) => void;
  /** Lets the shell header render zoom/fit/search/grid in its slots. */
  onToolbarState?: (state: BpmnToolbarState) => void;
}

export interface BpmnToolbarHandle {
  openSize(): void;
  openLink(): void;
}

const ALIGN_ACTIONS = [
  { type: "left", label: "Align left", icon: "align-left" },
  { type: "center", label: "Align center", icon: "align-center" },
  { type: "right", label: "Align right", icon: "align-right" },
  { type: "top", label: "Align top", icon: "align-top" },
  { type: "middle", label: "Align middle", icon: "align-middle" },
  { type: "bottom", label: "Align bottom", icon: "align-bottom" },
] as const;

const TOOLBAR_EVENTS = [
  "selection.changed",
  "commandStack.changed",
  "element.changed",
  "elements.changed",
  "canvas.viewbox.changed",
  "gridSnapping.toggle",
  "import.done",
];

function linkSignature(links: BpmnLinkInfo[]): string {
  return links
    .map((entry) => `${entry.element.id}\u0000${entry.href}`)
    .join("\u0001");
}

export const BpmnToolbar = forwardRef<BpmnToolbarHandle, Props>(
  function BpmnToolbar({ modeler, revision, post, onToolbarState }, ref) {
    const presets = useMemo(() => readBpmnColorPresets(), []);
    const [toolbar, setToolbar] =
      useState<BpmnToolbarState>(EMPTY_TOOLBAR_STATE);
    const [linkEntries, setLinkEntries] = useState<{
      signature: string;
      links: BpmnLinkInfo[];
    }>({ signature: "", links: [] });
    const [openPopover, setOpenPopover] = useState<PopoverKind>(null);
    const [linkDraft, setLinkDraft] = useState("");
    const [linkError, setLinkError] = useState("");
    const [sizeWidth, setSizeWidth] = useState("");
    const [sizeHeight, setSizeHeight] = useState("");
    const [sizeError, setSizeError] = useState("");

    const colorAnchorRef = useRef<HTMLSpanElement>(null);
    const sizeAnchorRef = useRef<HTMLSpanElement>(null);
    const linkAnchorRef = useRef<HTMLSpanElement>(null);
    const overlayIdsRef = useRef<string[]>([]);
    const postRef = useRef(post);
    postRef.current = post;
    const previousPopoverRef = useRef<PopoverKind>(null);

    useEffect(() => {
      onToolbarState?.(toolbar);
    }, [toolbar, onToolbarState]);

    useEffect(() => {
      if (!modeler) {
        setToolbar(EMPTY_TOOLBAR_STATE);
        setLinkEntries({ signature: "", links: [] });
        return;
      }
      const refresh = (): void => {
        const next = readToolbarState(modeler, presets);
        setToolbar(next);
        const signature = linkSignature(next.links);
        setLinkEntries((previous) =>
          previous.signature === signature
            ? previous
            : { signature, links: next.links },
        );
      };
      refresh();
      for (const event of TOOLBAR_EVENTS) modeler.on(event, refresh);
      return () => {
        for (const event of TOOLBAR_EVENTS) modeler.off?.(event, refresh);
      };
    }, [modeler, revision, presets]);

    useEffect(() => {
      if (openPopover === "size" && !toolbar.canSize) setOpenPopover(null);
      if (openPopover === "link" && !toolbar.canLink) setOpenPopover(null);
      if (openPopover === "color" && !toolbar.canColor) setOpenPopover(null);
    }, [openPopover, toolbar.canSize, toolbar.canLink, toolbar.canColor]);

    useEffect(() => {
      const previous = previousPopoverRef.current;
      if (previous && !openPopover) {
        const anchor =
          previous === "color"
            ? colorAnchorRef
            : previous === "size"
              ? sizeAnchorRef
              : linkAnchorRef;
        anchor.current?.querySelector<HTMLButtonElement>("button")?.focus();
      }
      previousPopoverRef.current = openPopover;
    }, [openPopover]);

    useEffect(() => {
      if (openPopover === "size" && toolbar.sizeElement) {
        setSizeWidth(String(Math.round(toolbar.sizeElement.width ?? 0)));
        setSizeHeight(String(Math.round(toolbar.sizeElement.height ?? 0)));
        setSizeError("");
      }
    }, [
      openPopover,
      toolbar.sizeElement?.id,
      toolbar.sizeElement?.width,
      toolbar.sizeElement?.height,
    ]);

    useEffect(() => {
      if (!modeler) return;
      const overlays = bpmnService<BpmnOverlaysLike>(modeler, "overlays");
      if (!overlays) return;
      const removeCurrent = (): void => {
        for (const id of overlayIdsRef.current) overlays.remove(id);
        overlayIdsRef.current = [];
      };
      removeCurrent();
      for (const { element, href } of linkEntries.links) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "bpmn-link-badge";
        button.textContent = "\u2197";
        button.title = href;
        button.setAttribute("aria-label", `Open link: ${href}`);
        button.addEventListener("click", (event) => {
          event.stopPropagation();
          postElementLink(postRef.current, href);
        });
        const id = overlays.add(element, "flow-link", {
          position: { top: -8, right: -8 },
          html: button,
        });
        overlayIdsRef.current.push(id);
      }
      return removeCurrent;
    }, [modeler, linkEntries]);

    const closePopover = useCallback(() => setOpenPopover(null), []);

    const openColor = (): void => {
      setOpenPopover((current) => (current === "color" ? null : "color"));
    };
    const showSize = useCallback(() => {
      if (!toolbar.sizeElement) return;
      setSizeWidth(String(Math.round(toolbar.sizeElement.width ?? 0)));
      setSizeHeight(String(Math.round(toolbar.sizeElement.height ?? 0)));
      setSizeError("");
      setOpenPopover("size");
    }, [toolbar.sizeElement]);
    const toggleSize = (): void => {
      if (openPopover === "size") {
        setOpenPopover(null);
        return;
      }
      showSize();
    };
    const showLink = useCallback(() => {
      setLinkDraft(toolbar.linkHref);
      setLinkError("");
      setOpenPopover("link");
    }, [toolbar.linkHref]);
    const toggleLink = (): void => {
      if (openPopover === "link") {
        setOpenPopover(null);
        return;
      }
      showLink();
    };
    useImperativeHandle(
      ref,
      () => ({ openSize: showSize, openLink: showLink }),
      [showSize, showLink],
    );

    const handleApplySize = (): void => {
      if (!modeler || !toolbar.sizeElement || !toolbar.sizeConstraints) return;
      const width = Number(sizeWidth);
      const height = Number(sizeHeight);
      const constraints: ResizeConstraints = toolbar.sizeConstraints;
      if (
        !Number.isFinite(width) ||
        !Number.isFinite(height) ||
        width < constraints.minWidth ||
        height < constraints.minHeight
      ) {
        setSizeError(
          `Minimum size is ${constraints.minWidth} x ${constraints.minHeight} px`,
        );
        return;
      }
      actionResize(modeler, toolbar.sizeElement, width, height);
      setSizeError("");
      setOpenPopover(null);
    };

    const handleSaveLink = (): void => {
      if (!modeler || !toolbar.linkElement) return;
      const validation = validateLinkHref(linkDraft);
      if (!validation.ok) {
        setLinkError(validation.error);
        return;
      }
      actionLink(modeler, toolbar.linkElement, validation.href);
      setLinkError("");
      setOpenPopover(null);
    };

    const handleOpenLink = (): void => {
      if (!toolbar.linkHref) return;
      postElementLink(post, toolbar.linkHref);
    };

    const handleRemoveLink = (): void => {
      if (!modeler || !toolbar.linkElement) return;
      actionLink(modeler, toolbar.linkElement, "");
      setLinkDraft("");
      setLinkError("");
      setOpenPopover(null);
    };

    const disabledReason = (reason: string): string =>
      modelerDisabledReason(toolbar.ready, reason);

    return (
      <div className="bpmn-toolbar" role="toolbar" aria-label="BPMN editor">
        <div className="bpmn-toolbar-group" role="group" aria-label="History">
          <IconButton
            size="sm"
            icon="undo"
            label={`Undo (${formatShortcut({ mod: true, key: "Z" })})`}
            disabled={!toolbar.canUndo}
            disabledReason={disabledReason("Nothing to undo")}
            onClick={() => modeler && actionUndo(modeler)}
          />
          <IconButton
            size="sm"
            icon="redo"
            label={`Redo (${formatShortcut({ mod: true, key: "Y" })})`}
            disabled={!toolbar.canRedo}
            disabledReason={disabledReason("Nothing to redo")}
            onClick={() => modeler && actionRedo(modeler)}
          />
        </div>

        <div className="bpmn-toolbar-group" role="group" aria-label="Arrange">
          {ALIGN_ACTIONS.map((action) => (
            <IconButton
              key={action.type}
              size="sm"
              icon={action.icon}
              label={action.label}
              disabled={!toolbar.canAlign}
              disabledReason={disabledReason(
                "Select at least two alignable shapes to align",
              )}
              onClick={() => modeler && actionAlign(modeler, action.type)}
            />
          ))}
          <IconButton
            size="sm"
            icon="distribute-horizontal"
            label="Distribute horizontally"
            disabled={!toolbar.canDistribute}
            disabledReason={disabledReason(
              "Select at least three eligible elements to distribute",
            )}
            onClick={() => modeler && actionDistribute(modeler, "horizontal")}
          />
          <IconButton
            size="sm"
            icon="distribute-vertical"
            label="Distribute vertically"
            disabled={!toolbar.canDistribute}
            disabledReason={disabledReason(
              "Select at least three eligible elements to distribute",
            )}
            onClick={() => modeler && actionDistribute(modeler, "vertical")}
          />
          <IconButton
            size="sm"
            icon="space-evenly-horizontal"
            label="Space evenly horizontally"
            disabled={!toolbar.canSpaceEvenly}
            disabledReason={disabledReason(
              "Select at least three eligible shapes to space evenly",
            )}
            onClick={() =>
              modeler &&
              actionSpaceEvenly(modeler, "horizontal", toolbar.gridActive)
            }
          />
          <IconButton
            size="sm"
            icon="space-evenly-vertical"
            label="Space evenly vertically"
            disabled={!toolbar.canSpaceEvenly}
            disabledReason={disabledReason(
              "Select at least three eligible shapes to space evenly",
            )}
            onClick={() =>
              modeler &&
              actionSpaceEvenly(modeler, "vertical", toolbar.gridActive)
            }
          />
          <IconButton
            size="sm"
            icon="move-origin"
            label="Move to origin"
            disabled={!toolbar.canMoveToOrigin}
            disabledReason={disabledReason(
              "The diagram has no movable elements",
            )}
            onClick={() => modeler && actionMoveToOrigin(modeler)}
          />
        </div>

        <div className="bpmn-toolbar-group" role="group" aria-label="Selection">
          <span className="bpmn-toolbar-anchor" ref={colorAnchorRef}>
            <Button
              variant="ghost"
              size="sm"
              iconStart="paintcan"
              pressed={openPopover === "color"}
              disabled={!toolbar.canColor}
              disabledReason={disabledReason("Select an element to color")}
              onClick={openColor}
            >
              Color
            </Button>
          </span>
          <Popover
            open={openPopover === "color"}
            anchorRef={colorAnchorRef}
            onClose={closePopover}
            placement="bottom-start"
            label="Element colors"
          >
            <div
              className="bpmn-color-grid"
              role="group"
              aria-label="Element colors"
            >
              {presets.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  className="bpmn-color-swatch"
                  aria-label={preset.name}
                  title={preset.name}
                  aria-pressed={toolbar.currentColorId === preset.id}
                  onClick={() => modeler && actionColor(modeler, preset)}
                >
                  <span
                    className="bpmn-color-dot"
                    style={{
                      background: preset.fill || "transparent",
                      borderColor:
                        preset.stroke || "var(--color-border-strong)",
                    }}
                  />
                </button>
              ))}
            </div>
          </Popover>

          <span className="bpmn-toolbar-anchor" ref={sizeAnchorRef}>
            <Button
              variant="ghost"
              size="sm"
              iconStart="resize"
              pressed={openPopover === "size"}
              disabled={!toolbar.canSize}
              disabledReason={disabledReason(
                "Select one resizable shape to set its size",
              )}
              onClick={toggleSize}
            >
              Size
            </Button>
          </span>
          <Popover
            open={openPopover === "size"}
            anchorRef={sizeAnchorRef}
            onClose={closePopover}
            placement="bottom-start"
            label="Element size"
          >
            <div className="bpmn-popover-form">
              <label className="bpmn-popover-field">
                <span className="bpmn-popover-label">Width (px)</span>
                <input
                  className="ui-input ui-input-sm"
                  type="number"
                  min={toolbar.sizeConstraints?.minWidth ?? 1}
                  value={sizeWidth}
                  onChange={(event) => {
                    const value = event.currentTarget.value;
                    setSizeWidth(value);
                    if (toolbar.sizeConstraints?.square) setSizeHeight(value);
                  }}
                />
              </label>
              <label className="bpmn-popover-field">
                <span className="bpmn-popover-label">Height (px)</span>
                <input
                  className="ui-input ui-input-sm"
                  type="number"
                  min={toolbar.sizeConstraints?.minHeight ?? 1}
                  value={sizeHeight}
                  readOnly={toolbar.sizeConstraints?.square}
                  onChange={(event) => setSizeHeight(event.currentTarget.value)}
                />
              </label>
              {toolbar.sizeConstraints?.square ? (
                <p className="bpmn-popover-hint">
                  Events stay square; height follows width.
                </p>
              ) : null}
              {sizeError ? (
                <div className="bpmn-popover-error" role="alert">
                  {sizeError}
                </div>
              ) : null}
              <div className="bpmn-popover-actions">
                <Button variant="primary" size="sm" onClick={handleApplySize}>
                  Apply
                </Button>
              </div>
            </div>
          </Popover>

          <span className="bpmn-toolbar-anchor" ref={linkAnchorRef}>
            <Button
              variant="ghost"
              size="sm"
              iconStart="link"
              pressed={openPopover === "link"}
              disabled={!toolbar.canLink}
              disabledReason={disabledReason(
                "Select one non-label element to link",
              )}
              onClick={toggleLink}
            >
              Link
            </Button>
          </span>
          <Popover
            open={openPopover === "link"}
            anchorRef={linkAnchorRef}
            onClose={closePopover}
            placement="bottom-start"
            label="Element link"
          >
            <div className="bpmn-popover-form">
              <label className="bpmn-popover-field">
                <span className="bpmn-popover-label">Link target</span>
                <input
                  className="ui-input ui-input-sm"
                  type="text"
                  value={linkDraft}
                  placeholder="https://… or notes/process.md#section"
                  aria-invalid={linkError ? true : undefined}
                  onChange={(event) => {
                    setLinkDraft(event.currentTarget.value);
                    if (linkError) setLinkError("");
                  }}
                />
              </label>
              <p className="bpmn-popover-hint">
                URL, mailto, or a workspace path. Save an empty field to remove
                the link.
              </p>
              {linkError ? (
                <div className="bpmn-popover-error" role="alert">
                  {linkError}
                </div>
              ) : null}
              <div className="bpmn-popover-actions">
                {toolbar.linkHref ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={handleOpenLink}
                  >
                    Open
                  </Button>
                ) : null}
                {toolbar.linkHref ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={handleRemoveLink}
                  >
                    Remove
                  </Button>
                ) : null}
                <Button variant="primary" size="sm" onClick={handleSaveLink}>
                  Save
                </Button>
              </div>
            </div>
          </Popover>
        </div>
      </div>
    );
  },
);
BpmnToolbar.displayName = "BpmnToolbar";

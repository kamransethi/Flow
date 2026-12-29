/**
 * Spec 158: the HTML outline panel. Live preview on the left, outline (closed
 * by default) on the right. Field edits go to the host through `OutlineSync`; the preview is
 * patched as you type and reloaded only when the host sends a new page.
 */
import {
  useCallback,
  useEffect,
  useReducer,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { PanelShell } from "../components/PanelShell";
import { PanelStatus } from "../components/PanelStatus";
import { EmptyState } from "../components/EmptyState";
import { InlineStatus } from "../components/InlineStatus";
import { IconButton } from "../components/IconButton";
import { Button } from "../components/Button";
import { Input } from "../components/Field";
import { openGitSyncDialog } from "../core/gitSyncDialog";
import { MessageType, postTypedMessage } from "../../shared/messageTypes";
import {
  HTML_OUTLINE_COLLAPSE_THRESHOLD,
  type HtmlOutline,
  type HtmlOutlineField,
  type HtmlOutlineGroup,
} from "../../shared/htmlOutline";
import type { HtmlOutlineLoadPayload } from "../../shared/payloads/htmlOutlinePayloads";
import {
  HTML_OUTLINE_PREF_DEFAULTS,
  type HtmlOutlinePrefKey,
} from "../../shared/htmlOutlinePrefs";
import { OutlineSync } from "./outlineSync";
import { fieldDomId, OutlineGroups } from "./OutlineGroups";
import { PreviewFrame, type PreviewHandle } from "./PreviewFrame";

const FLUSH_DELAY_MS = 300;
/** Save and Save to Git give up waiting for a stuck edit after this long. */
const SYNC_WAIT_MS = 4500;
/** Narrowest the outline or the preview can be dragged to, in px. */
const MIN_OUTLINE = 240;
const MIN_PREVIEW = 240;

export interface HtmlOutlineAppProps {
  title: string;
}

function groupOf(
  outline: HtmlOutline,
  id: number,
): HtmlOutlineGroup | undefined {
  return outline.groups.find((g) =>
    g.blocks.some((b) => b.fields.some((f) => f.id === id)),
  );
}

export function HtmlOutlineApp({ title }: HtmlOutlineAppProps) {
  const sync = useRef(
    new OutlineSync((batch) =>
      postTypedMessage(MessageType.HTML_OUTLINE_EDIT, batch),
    ),
  ).current;
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  const [outline, setOutline] = useState<HtmlOutline | null>(null);
  const [fileName, setFileName] = useState(title);
  const [notice, setNotice] = useState<string | undefined>();
  const [previewHtml, setPreviewHtml] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [closed, setClosed] = useState<ReadonlySet<number>>(new Set());
  const [lastFocused, setLastFocused] = useState<number | null>(null);
  const [dirty, setDirty] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [slideAnchor, setSlideAnchor] = useState(-1);
  const [dragging, setDragging] = useState(false);
  // Spec 163: typing on the slide. The three prefs are remembered by the host.
  const [prefs, setPrefs] = useState(HTML_OUTLINE_PREF_DEFAULTS);
  const [fullScreen, setFullScreen] = useState(false);
  const { editOnSlide, showEditableHints: showHints, showOutline } = prefs;
  const outlineHidden = !showOutline || fullScreen;
  const [outlineWidth, setOutlineWidth] = useState<number | null>(null);
  const body = useRef<HTMLDivElement>(null);
  const dragFrom = useRef<{ x: number; w: number } | null>(null);
  const afterSync = useRef<(() => void) | null>(null);
  const focused = useRef<number | null>(null);
  const preview = useRef<PreviewHandle>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const firstLoad = useRef(true);
  /** The run the caret is in on the slide, or -1. */
  const slideRun = useRef(-1);
  /** The next load follows the panel's own undo / redo (patch even the edited run). */
  const afterUndo = useRef(false);

  const scheduleFlush = useCallback(
    (delay = FLUSH_DELAY_MS) => {
      clearTimeout(timer.current);
      timer.current = setTimeout(() => sync.flush(), delay);
    },
    [sync],
  );

  const runAfterSync = useCallback(() => {
    const action = afterSync.current;
    afterSync.current = null;
    action?.();
  }, []);

  /** Runs `action` once every typed change has reached the file. */
  const whenSynced = useCallback(
    (action: () => void) => {
      if (!sync.hasPending()) {
        action();
        return;
      }
      afterSync.current = action;
      clearTimeout(timer.current);
      sync.flush();
      setTimeout(runAfterSync, SYNC_WAIT_MS);
    },
    [sync, runAfterSync],
  );

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      const m = e.data as {
        type?: string;
        message?: unknown;
      } & Partial<HtmlOutlineLoadPayload>;
      if (m?.type === MessageType.HTML_OUTLINE_ERROR) {
        setLoadError(
          typeof m.message === "string"
            ? m.message
            : "The page could not be read.",
        );
        return;
      }
      if (m?.type !== MessageType.HTML_OUTLINE_LOAD || !m.outline) return;
      setLoadError(null);
      setDirty(Boolean(m.dirty));
      const changed = sync.load(m.outline, m.version ?? -1, m.notice);
      setOutline(m.outline);
      setFileName(m.fileName ?? title);
      setNotice(m.notice);
      if (firstLoad.current) {
        firstLoad.current = false;
        if (m.prefs) setPrefs(m.prefs);
        if (m.outline.fieldCount > HTML_OUTLINE_COLLAPSE_THRESHOLD) {
          setClosed(new Set(m.outline.groups.map((g) => g.id)));
        }
      }
      if (typeof m.previewHtml === "string") setPreviewHtml(m.previewHtml);
      else preview.current?.patch(changed, afterUndo.current);
      afterUndo.current = false;
      if (sync.hasPending()) scheduleFlush();
      else runAfterSync();
      rerender();
    };
    window.addEventListener("message", onMessage);
    postTypedMessage(MessageType.HTML_OUTLINE_READY, {});
    return () => window.removeEventListener("message", onMessage);
  }, [sync, title, scheduleFlush, runAfterSync]);

  const setPref = (key: HtmlOutlinePrefKey, value: boolean) => {
    setPrefs((p) => ({ ...p, [key]: value }));
    postTypedMessage(MessageType.HTML_OUTLINE_PREF, { key, value });
  };

  const toggleFullScreen = () => {
    const on = !fullScreen;
    setFullScreen(on);
    postTypedMessage(MessageType.HTML_OUTLINE_FULL_SCREEN, { on });
  };

  const onInput = (id: number, value: string) => {
    sync.input(id, value);
    setNotice(undefined);
    preview.current?.patch([{ id, text: value }]);
    rerender();
    scheduleFlush();
  };

  /** Typed on the slide: like a field edit, but the page already shows it. */
  const onSlideInput = (id: number, value: string) => {
    sync.input(id, value);
    setNotice(undefined);
    rerender();
    scheduleFlush();
  };

  const onSlideEditing = (id: number) => {
    const prev = slideRun.current;
    if (prev === id) return;
    slideRun.current = id;
    if (prev >= 0) {
      if (focused.current === prev) focused.current = null;
      sync.release(prev);
      scheduleFlush(0);
    }
    if (id >= 0) {
      focused.current = id;
      setLastFocused(id);
    }
    rerender();
  };

  const onSlideKey = (action: "save" | "undo" | "redo") => {
    if (action === "save") {
      save();
      return;
    }
    whenSynced(() => {
      afterUndo.current = true;
      setTimeout(() => {
        afterUndo.current = false;
      }, SYNC_WAIT_MS);
      postTypedMessage(MessageType.HTML_OUTLINE_UNDO, {
        redo: action === "redo",
      });
    });
  };

  const onFocus = (field: HtmlOutlineField, group: HtmlOutlineGroup) => {
    focused.current = field.id;
    setLastFocused(field.id);
    preview.current?.reveal(
      field.id,
      group.kind === "slide" ? group.anchor : -1,
    );
  };

  const onBlur = (id: number) => {
    if (focused.current === id) focused.current = null;
    // An emptied field shows the file's text again; so does the slide.
    if (sync.release(id))
      preview.current?.patch([{ id, text: sync.value(id) }]);
    scheduleFlush(0);
    rerender();
  };

  const onSelectFromPreview = (id: number, fromEdit = false) => {
    if (!outline) return;
    const group = groupOf(outline, id);
    setLastFocused(id);
    const focus = () => {
      const el = document.getElementById(fieldDomId(id));
      if (!fromEdit) el?.focus();
      el?.scrollIntoView({ block: "nearest" });
    };
    if (query) setQuery("");
    if (group && closed.has(group.id)) {
      setClosed((c) => new Set([...c].filter((g) => g !== group.id)));
      requestAnimationFrame(focus);
    } else focus();
  };

  /** A reloaded page shows the file; put back text that isn't saved yet. */
  const onPreviewReady = () => {
    if (!outline) return;
    const changes: Array<{ id: number; text: string }> = [];
    for (const g of outline.groups) {
      for (const b of g.blocks) {
        for (const f of b.fields) {
          const v = sync.value(f.id);
          if (v !== f.text) changes.push({ id: f.id, text: v });
        }
      }
    }
    preview.current?.patch(changes);
  };

  const save = () =>
    whenSynced(() =>
      postTypedMessage(MessageType.HTML_OUTLINE_EDIT, {
        version: sync.loadedVersion,
        edits: [],
        save: true,
      }),
    );
  const saveToGit = () =>
    openGitSyncDialog((commitMessage) =>
      whenSynced(() =>
        postTypedMessage(MessageType.TRIGGER_GIT_SYNC, { commitMessage }),
      ),
    );

  const openAsText = () =>
    postTypedMessage(MessageType.HTML_OUTLINE_OPEN, { as: "text" });
  // Pending slide edits reach the host first, which then saves and opens.
  const openInBrowser = () =>
    whenSynced(() =>
      postTypedMessage(MessageType.HTML_OUTLINE_OPEN, { as: "browser" }),
    );
  const count = outline?.fieldCount ?? 0;
  const slides = outline?.groups.filter((g) => g.kind === "slide") ?? [];
  const slideIndex = slides.findIndex((g) => g.anchor === slideAnchor);
  const unsaved = dirty || sync.hasPending();
  const fieldsText = count === 1 ? "1 field" : `${count} fields`;
  const fieldsLabel =
    slides.length > 1 ? `${slides.length} slides, ${fieldsText}` : fieldsText;

  let status = null;
  if (loadError)
    status = (
      <PanelStatus
        state="error"
        title="This page could not be read"
        description={loadError}
        action={{
          label: "Retry",
          onClick: () => {
            setLoadError(null);
            postTypedMessage(MessageType.HTML_OUTLINE_READY, {});
          },
        }}
      />
    );
  else if (!outline)
    status = <PanelStatus state="loading" title="Reading the page…" />;
  else if (count === 0) {
    status = (
      <PanelStatus
        state="empty"
        title="No editable text"
        description="This page has no text in its markup. If a script builds the slides from data, ask your agent to rebuild the deck with the flow-presentation skill so every word sits in the page; or open it as text to edit the script."
        action={{ label: "Open as text", onClick: openAsText }}
      />
    );
  }

  const visible = outline ? outline.groups : [];
  const noMatches =
    query.trim() !== "" &&
    !visible.some((g) =>
      g.blocks.some((b) =>
        b.fields.some((f) =>
          `${sync.value(f.id)} ${b.label} ${g.title}`
            .toLowerCase()
            .includes(query.trim().toLowerCase()),
        ),
      ),
    );

  const clampWidth = (w: number) =>
    Math.max(
      MIN_OUTLINE,
      Math.min(w, (body.current?.clientWidth ?? 1000) - MIN_PREVIEW),
    );
  const startResize = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(true);
    dragFrom.current = {
      x: e.clientX,
      w:
        body.current?.querySelector(".ho-outline")?.getBoundingClientRect()
          .width ?? MIN_OUTLINE,
    };
  };
  const moveResize = (e: ReactPointerEvent<HTMLElement>) => {
    const from = dragFrom.current;
    if (from) setOutlineWidth(clampWidth(from.w - (e.clientX - from.x)));
  };
  const endResize = () => {
    dragFrom.current = null;
    setDragging(false);
  };
  const keyResize = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    const current =
      outlineWidth ??
      body.current?.querySelector(".ho-outline")?.getBoundingClientRect()
        .width ??
      MIN_OUTLINE;
    setOutlineWidth(clampWidth(current + (e.key === "ArrowLeft" ? 24 : -24)));
  };

  const firstSlide = slideIndex <= 0 && slideIndex !== -1;
  const lastSlide = slideIndex === slides.length - 1;
  const prevReason =
    firstSlide && slides.length > 0 ? "This is the first slide" : undefined;
  const nextReason =
    lastSlide && slides.length > 0 ? "This is the last slide" : undefined;
  const stepSlide = (dir: 1 | -1) => preview.current?.step(dir);

  return (
    <PanelShell
      title="Outline"
      fileName={fileName}
      label={`Outline of ${fileName}`}
      items={[
        {
          id: "filter",
          slot: "primary",
          tier: "essential",
          rank: 1,
          menuGroup: "Outline",
          label: "Filter fields",
          compact: "min",
          neverFold: true,
          content: (
            <Input
              type="search"
              size="sm"
              className="ho-filter"
              placeholder="Filter text"
              aria-label="Filter fields"
              value={query}
              onChange={(e) => setQuery(e.currentTarget.value)}
            />
          ),
          onSelect: (wrapper) =>
            wrapper.querySelector<HTMLInputElement>("input")?.focus(),
        },
        {
          id: "count",
          slot: "primary",
          tier: "decorative",
          rank: 1,
          menuGroup: "Outline",
          label: fieldsLabel,
          hideInMenu: true,
          content: <span className="ho-count">{fieldsLabel}</span>,
        },
        ...(slides.length > 1
          ? [
              {
                id: "slide.prev",
                slot: "primary" as const,
                tier: "standard" as const,
                unit: "slide",
                rank: 10,
                menuGroup: "Slides",
                label: "Previous slide",
                icon: "chevron-left",
                content: (
                  <IconButton
                    tooltip="bottom"
                    icon="chevron-left"
                    label="Previous slide"
                    size="sm"
                    disabled={prevReason !== undefined}
                    disabledReason={prevReason}
                    onClick={() => stepSlide(-1)}
                  />
                ),
              },
              {
                id: "slide.label",
                slot: "primary" as const,
                tier: "standard" as const,
                unit: "slide",
                rank: 10,
                menuGroup: "Slides",
                label: "Slide position",
                hideInMenu: true,
                content: (
                  <span className="ho-slide-label" aria-live="polite">
                    {slideIndex >= 0
                      ? `Slide ${slideIndex + 1} of ${slides.length}`
                      : `${slides.length} slides`}
                  </span>
                ),
              },
              {
                id: "slide.next",
                slot: "primary" as const,
                tier: "standard" as const,
                unit: "slide",
                rank: 10,
                menuGroup: "Slides",
                label: "Next slide",
                icon: "chevron-right",
                content: (
                  <IconButton
                    tooltip="bottom"
                    icon="chevron-right"
                    label="Next slide"
                    size="sm"
                    disabled={nextReason !== undefined}
                    disabledReason={nextReason}
                    onClick={() => stepSlide(1)}
                  />
                ),
              },
            ]
          : []),
        {
          id: "save",
          slot: "actions",
          tier: "commit",
          menuGroup: "Save",
          label: "Save",
          icon: "save",
          content: (
            <Button
              variant={unsaved ? "primary" : "secondary"}
              size="sm"
              iconStart="save"
              disabled={!unsaved}
              disabledReason="No unsaved changes"
              onClick={save}
            >
              Save
            </Button>
          ),
        },
        {
          id: "save.git",
          slot: "actions",
          tier: "standard",
          rank: 10,
          menuGroup: "Save",
          label: "Save to Git",
          icon: "git-commit",
          content: (
            <IconButton
              tooltip="bottom"
              icon="git-commit"
              label="Save to Git"
              onClick={saveToGit}
            />
          ),
        },
        {
          id: "open.browser",
          slot: "actions",
          tier: "standard",
          rank: 20,
          menuGroup: "Open",
          label: "Open in browser",
          icon: "link-external",
          dropLabel: true,
          labelRank: 1,
          content: (
            <Button
              variant="secondary"
              size="sm"
              iconStart="link-external"
              onClick={openInBrowser}
            >
              Open in browser
            </Button>
          ),
        },
        {
          id: "open.text",
          slot: "actions",
          tier: "standard",
          rank: 30,
          menuGroup: "Open",
          label: "Open as text",
          icon: "file-code",
          dropLabel: true,
          labelRank: 2,
          content: (
            <Button
              variant="secondary"
              size="sm"
              iconStart="file-code"
              onClick={openAsText}
            >
              Open as text
            </Button>
          ),
        },
        {
          id: "show.source",
          slot: "actions",
          tier: "secondary",
          rank: 10,
          menuGroup: "Edit",
          label: "Show in source",
          icon: "go-to-file",
          content: (
            <IconButton
              tooltip="bottom"
              icon="go-to-file"
              label="Show in source"
              disabled={lastFocused === null}
              disabledReason={
                lastFocused === null ? "Select a field first" : undefined
              }
              onClick={() => {
                if (lastFocused !== null) {
                  postTypedMessage(MessageType.HTML_OUTLINE_REVEAL_SOURCE, {
                    id: lastFocused,
                  });
                }
              }}
            />
          ),
        },
        {
          id: "edit.slide",
          slot: "actions",
          tier: "standard",
          rank: 40,
          menuGroup: "Edit",
          label: "Edit text on the slide",
          icon: "edit",
          content: (
            <IconButton
              tooltip="bottom"
              icon="edit"
              label="Edit text on the slide"
              pressed={editOnSlide}
              onClick={() => setPref("editOnSlide", !editOnSlide)}
            />
          ),
        },
        {
          id: "edit.hints",
          slot: "actions",
          tier: "secondary",
          rank: 20,
          menuGroup: "Edit",
          label: "Show editable text",
          icon: "eye",
          content: (
            <IconButton
              tooltip="bottom"
              icon="eye"
              label="Show editable text"
              pressed={showHints && editOnSlide}
              disabled={!editOnSlide}
              disabledReason={
                editOnSlide ? undefined : "Turn on editing on the slide first"
              }
              onClick={() => setPref("showEditableHints", !showHints)}
            />
          ),
        },
        {
          id: "outline.toggle",
          slot: "actions",
          tier: "secondary",
          rank: 30,
          menuGroup: "View",
          label: () => (showOutline ? "Hide outline" : "Show outline"),
          icon: "layout-sidebar-right",
          content: (
            <IconButton
              tooltip="bottom"
              icon="layout-sidebar-right"
              label={showOutline ? "Hide outline" : "Show outline"}
              pressed={showOutline && !fullScreen}
              disabled={fullScreen}
              disabledReason={fullScreen ? "Exit full screen first" : undefined}
              onClick={() => setPref("showOutline", !showOutline)}
            />
          ),
        },
        {
          id: "fullscreen",
          slot: "actions",
          tier: "secondary",
          rank: 40,
          menuGroup: "View",
          label: () => (fullScreen ? "Exit full screen" : "Full screen"),
          icon: "screen-full",
          content: (
            <IconButton
              tooltip="bottom"
              icon={fullScreen ? "screen-normal" : "screen-full"}
              label={fullScreen ? "Exit full screen" : "Full screen"}
              pressed={fullScreen}
              onClick={toggleFullScreen}
            />
          ),
        },
        {
          id: "expand.all",
          slot: "actions",
          tier: "decorative",
          rank: 2,
          menuGroup: "View",
          label: "Expand all groups",
          icon: "expand-all",
          content: (
            <IconButton
              tooltip="bottom"
              icon="expand-all"
              label="Expand all groups"
              onClick={() => setClosed(new Set())}
            />
          ),
        },
        {
          id: "collapse.all",
          slot: "actions",
          tier: "decorative",
          rank: 3,
          menuGroup: "View",
          label: "Collapse all groups",
          icon: "collapse-all",
          content: (
            <IconButton
              tooltip="bottom"
              icon="collapse-all"
              label="Collapse all groups"
              onClick={() =>
                setClosed(new Set((outline?.groups ?? []).map((g) => g.id)))
              }
            />
          ),
        },
      ]}
      status={status}
    >
      <div
        className="ho-body"
        ref={body}
        data-outline={String(!outlineHidden)}
        data-dragging={dragging || undefined}
        onPointerMove={moveResize}
        onPointerUp={endResize}
        onPointerCancel={endResize}
        style={
          outlineWidth === null
            ? undefined
            : ({ "--ho-outline-w": `${outlineWidth}px` } as CSSProperties)
        }
      >
        {previewHtml !== null ? (
          <PreviewFrame
            ref={preview}
            html={previewHtml}
            edit={editOnSlide}
            hints={showHints}
            onSelect={onSelectFromPreview}
            onInput={onSlideInput}
            onEditing={onSlideEditing}
            onKey={onSlideKey}
            onReady={onPreviewReady}
            onSlide={setSlideAnchor}
          />
        ) : null}
        {!outlineHidden && previewHtml !== null ? (
          <div
            className="ho-splitter"
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize outline and preview"
            aria-valuenow={outlineWidth ?? undefined}
            tabIndex={0}
            onPointerDown={startResize}
            onKeyDown={keyResize}
            onDoubleClick={() => setOutlineWidth(null)}
          />
        ) : null}
        <div className="ho-outline" role="region" aria-label="Text fields">
          {notice ? (
            <InlineStatus
              state="warning"
              message={notice}
              className="ho-notice"
            />
          ) : null}
          {noMatches ? (
            <EmptyState
              icon="search"
              title="No text matches"
              description={`Nothing in this page contains “${query.trim()}”.`}
              action={{ label: "Clear filter", onClick: () => setQuery("") }}
            />
          ) : (
            <OutlineGroups
              groups={visible}
              closed={closed}
              query={query}
              value={(id) => sync.value(id)}
              current={lastFocused}
              onToggle={(id, open) =>
                setClosed((c) => {
                  const next = new Set(c);
                  if (open) next.delete(id);
                  else next.add(id);
                  return next;
                })
              }
              onInput={onInput}
              onFocus={onFocus}
              onBlur={onBlur}
            />
          )}
        </div>
      </div>
    </PanelShell>
  );
}

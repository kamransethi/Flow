/**
 * Engine-generic diagram modeler panel chrome (spec 196). Owns the modeler
 * lifecycle, file/block document sync, Apply/Cancel chrome and error state; an
 * engine adapter supplies the modeler factory, toolbar and header controls.
 */
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from "react";
import { MessageType } from "../../shared/messageTypes";
import type { DiagramFormatId } from "../../shared/diagramRegistry.generated";
import { PanelShell, type PanelShellItem } from "./PanelShell";
import { Button } from "./Button";
import { InlineError } from "./InlineError";
import { PanelStatus } from "./PanelStatus";
import { splitPanelTitle } from "../shared/panelTitle";
import {
  createChangeReporter,
  importInPlace,
  importInitial,
  modelerErrorText,
  type ChangeReporter,
  type ModelerLike,
} from "../core/modelerPanelSync";
import {
  MODELER_LOADING_REASON,
  type ModelerPanelMode,
} from "../core/modelerPanel";

export interface ModelerPanelMessages {
  createFailed: string;
  openFailed: string;
  recordFailed: string;
  applyFailed: string;
  applyFailedHint: string;
  updateFailed: string;
  updateFailedHint: string;
  openFileHint: string;
  openBlockHint: string;
  recordHint: string;
}

const DEFAULT_MESSAGES: ModelerPanelMessages = {
  createFailed: "The diagram editor could not start",
  openFailed: "This diagram could not be opened",
  recordFailed: "Your last change could not be recorded",
  applyFailed: "The diagram could not be applied to the note",
  applyFailedHint:
    "Your edits are still open here. Check the note and try Apply to note again.",
  updateFailed: "The file changed but could not be shown",
  updateFailedHint:
    "Fix the source in a text editor, or undo the change there.",
  openFileHint: "Fix the source in a text editor, or reopen it as text.",
  openBlockHint: "Cancel, then fix the diagram source in the note.",
  recordHint: "Undo the change and try again.",
};

interface PanelError {
  message: string;
  reason?: string;
  hint?: string;
  retry?: () => void;
}

export interface ModelerHeader {
  items?: readonly PanelShellItem[];
}

export interface ModelerToolbarContext<TModeler extends ModelerLike, TState> {
  modeler: TModeler | null;
  revision: number;
  post: (message: unknown) => void;
  onToolbarState: (state: TState) => void;
}

export interface ModelerHeaderContext<
  TModeler extends ModelerLike,
  TState extends { ready: boolean },
> {
  modeler: TModeler | null;
  toolbarState: TState;
  loadingReason: string;
}

export interface ModelerPanelProps<
  TModeler extends ModelerLike,
  TState extends { ready: boolean },
> {
  format: DiagramFormatId;
  content: string;
  requestId: string;
  mode: ModelerPanelMode;
  post: (message: unknown) => void;
  createModeler: (container: HTMLElement) => Promise<TModeler>;
  titleLabel: string;
  mark?: string;
  emptyToolbarState: TState;
  messages?: Partial<ModelerPanelMessages>;
  toolbar: (ctx: ModelerToolbarContext<TModeler, TState>) => ReactNode;
  header?: (ctx: ModelerHeaderContext<TModeler, TState>) => ModelerHeader;
  onContextMenu?: (
    event: ReactMouseEvent<HTMLDivElement>,
    modeler: TModeler,
  ) => void;
  onResetUi?: () => void;
}

function isSaveShortcut(e: KeyboardEvent): boolean {
  return (e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === "s";
}

export function ModelerPanel<
  TModeler extends ModelerLike,
  TState extends { ready: boolean },
>({
  format,
  content,
  requestId,
  mode,
  post,
  createModeler,
  titleLabel,
  mark = "graph",
  emptyToolbarState,
  messages: messageOverrides,
  toolbar,
  header,
  onContextMenu,
  onResetUi,
}: ModelerPanelProps<TModeler, TState>) {
  const canvasRef = useRef<HTMLDivElement>(null);
  const modelerRef = useRef<TModeler | null>(null);
  const reporterRef = useRef<ChangeReporter | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<PanelError | null>(null);
  const [applying, setApplying] = useState(false);
  const [modeler, setModeler] = useState<TModeler | null>(null);
  const [revision, setRevision] = useState(0);
  const [toolbarState, setToolbarState] = useState<TState>(emptyToolbarState);
  const messages = { ...DEFAULT_MESSAGES, ...messageOverrides };
  const ensureReporter = (target: TModeler): void => {
    if (mode !== "file" || reporterRef.current) return;
    reporterRef.current = createChangeReporter(
      target,
      (next) =>
        post({
          type: MessageType.MODELER_DOCUMENT_CHANGED,
          format,
          content: next,
        }),
      (reason) =>
        setError({
          message: messages.recordFailed,
          reason,
          hint: messages.recordHint,
        }),
    );
  };

  useEffect(() => {
    const container = canvasRef.current;
    if (!container) return;
    let destroyed = false;

    (async () => {
      let created: TModeler;
      try {
        created = await createModeler(container);
      } catch (err) {
        if (destroyed) return;
        setLoading(false);
        setError({
          message: messages.createFailed,
          reason: modelerErrorText(err),
          hint: "Close this tab and open the diagram again.",
        });
        return;
      }
      if (destroyed) {
        created.destroy();
        return;
      }
      modelerRef.current = created;
      const runImport = async (target: TModeler): Promise<void> => {
        setLoading(true);
        try {
          await importInitial(target, content);
          if (destroyed) return;
          setError(null);
          setModeler(target);
          setRevision((value) => value + 1);
          ensureReporter(target);
        } catch (err) {
          if (destroyed) return;
          setError({
            message: messages.openFailed,
            reason: modelerErrorText(err),
            hint:
              mode === "file" ? messages.openFileHint : messages.openBlockHint,
            retry: () => void runImport(target),
          });
        } finally {
          if (!destroyed) setLoading(false);
        }
      };
      await runImport(created);
    })();

    return () => {
      destroyed = true;
      onResetUi?.();
      reporterRef.current?.dispose();
      reporterRef.current = null;
      modelerRef.current?.destroy();
      modelerRef.current = null;
    };
    // The initial content is read once; later changes arrive as messages.
  }, []);

  useEffect(() => {
    if (mode !== "file") return;
    const onMessage = (event: MessageEvent) => {
      const msg = event.data as
        { type?: string; format?: unknown; content?: unknown } | undefined;
      if (msg?.type !== MessageType.MODELER_DOCUMENT_UPDATE) return;
      if (msg.format !== format) return;
      if (typeof msg.content !== "string") return;
      const live = modelerRef.current;
      if (!live) return;
      if (msg.content === reporterRef.current?.lastReported()) return;
      onResetUi?.();
      importInPlace(live, msg.content).then(
        () => {
          setError(null);
          setModeler(live);
          setRevision((value) => value + 1);
          ensureReporter(live);
        },
        (err: unknown) =>
          setError({
            message: messages.updateFailed,
            reason: modelerErrorText(err),
            hint: messages.updateFailedHint,
          }),
      );
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (isSaveShortcut(e)) void reporterRef.current?.flush();
    };
    window.addEventListener("message", onMessage);
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.removeEventListener("message", onMessage);
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [
    mode,
    format,
    messages.updateFailed,
    messages.updateFailedHint,
    onResetUi,
  ]);

  const handleApply = useCallback(async () => {
    const live = modelerRef.current;
    if (!live || !modeler) return;
    setError(null);
    setApplying(true);
    try {
      const { xml: savedXml } = await live.saveXML({ format: true });
      const { svg } = await live.saveSVG();
      post({
        type: MessageType.MODELER_PANEL_SAVE,
        format,
        requestId,
        content: savedXml ?? "",
        svg,
      });
    } catch (err) {
      setError({
        message: messages.applyFailed,
        reason: modelerErrorText(err),
        retry: () => void handleApply(),
      });
    } finally {
      setApplying(false);
    }
  }, [format, requestId, post, messages.applyFailed, modeler]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const msg = event.data as
        | {
            type?: string;
            format?: unknown;
            ok?: unknown;
            error?: unknown;
          }
        | undefined;
      if (
        msg?.type !== MessageType.MODELER_PANEL_SAVE_RESULT ||
        msg.format !== format
      ) {
        return;
      }
      if (msg.ok === true) {
        setError(null);
        return;
      }
      setError({
        message: messages.applyFailed,
        reason:
          typeof msg.error === "string"
            ? msg.error
            : "The note did not accept the change.",
        hint: messages.applyFailedHint,
      });
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [format, messages.applyFailed, messages.applyFailedHint]);

  const handleCancel = useCallback(() => {
    post({ type: MessageType.MODELER_PANEL_CANCEL, format });
  }, [format, post]);

  const { title, fileName } = splitPanelTitle(document.title, titleLabel);
  const headerParts = header?.({
    modeler,
    toolbarState,
    loadingReason: MODELER_LOADING_REASON,
  });

  return (
    <div className={`${format}-panel-root`} data-mode={mode}>
      <PanelShell
        title={title}
        fileName={fileName}
        mark={mark}
        items={[
          ...(headerParts?.items ?? []),
          ...(mode === "block"
            ? [
                {
                  id: "note.cancel",
                  slot: "actions" as const,
                  tier: "standard" as const,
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
                  slot: "actions" as const,
                  tier: "commit" as const,
                  menuGroup: "Note",
                  label: "Apply to note",
                  icon: "check",
                  content: (
                    <Button
                      variant="primary"
                      onClick={() => void handleApply()}
                      loading={applying}
                      disabled={loading || !modeler}
                      disabledReason={MODELER_LOADING_REASON}
                    >
                      Apply to note
                    </Button>
                  ),
                },
              ]
            : []),
        ]}
        status={
          loading ? (
            <PanelStatus state="loading" title="Loading diagram…" />
          ) : null
        }
      >
        {toolbar({
          modeler,
          revision,
          post,
          onToolbarState: (next: TState) => setToolbarState(next),
        })}
        {error ? (
          <div className={`${format}-panel-error`}>
            <InlineError
              message={error.message}
              reason={error.reason}
              hint={error.hint}
              onRetry={error.retry}
              onDismiss={() => setError(null)}
            />
          </div>
        ) : null}
        <div
          className={`${format}-panel-canvas`}
          onContextMenu={(event) => {
            const live = modelerRef.current;
            if (live) onContextMenu?.(event, live);
          }}
        >
          <div id={`${format}-canvas`} ref={canvasRef} />
        </div>
      </PanelShell>
    </div>
  );
}

import { useState, useCallback, useEffect, useMemo, useRef } from "react";
import { SettingsSection } from "../SettingsControls";
import { Button } from "../../../components/Button";
import { EmptyState } from "../../../components/EmptyState";
import { Input } from "../../../components/Field";
import { InlineError } from "../../../components/InlineError";
import { InlineStatus } from "../../../components/InlineStatus";
import { MenuButton } from "../../../components/Menu";
import { PanelStatus } from "../../../components/PanelStatus";
import { SegmentedControl } from "../../../components/SegmentedControl";
import { confirmDestructive } from "../confirmDestructive";
import { MessageType } from "../../../../shared/messageTypes";
import {
  BUILT_IN_PROMPT_NAMES,
  EMPTY_QUICK_PROMPT,
  canMovePrompt,
  duplicatePrompt,
  filterPrompts,
  isBuiltInPrompt,
  movePrompt,
  removePrompt,
  replacePrompt,
  setPromptEnabled,
  type MoveDirection,
  type QuickPrompt,
  type ScopeFilter,
} from "../../../../shared/quickPromptsModel";
import { QuickPromptCard } from "./QuickPromptCard";
import { QuickPromptEditor } from "./QuickPromptEditor";
import {
  failureStatus,
  statusFromMessage,
  type OperationStatus,
} from "./quickPromptsStatus";

export { statusFromMessage } from "./quickPromptsStatus";

export interface QuickPromptsSectionProps {
  /** `undefined` while the host has not answered yet. */
  prompts: QuickPrompt[] | undefined;
  onSave: (prompts: QuickPrompt[], action?: "save" | "delete") => void;
  onImport: () => void;
  onExport: () => void;
  onReset: () => void;
  /** Asks the host for the prompts again; enables Retry on a load error. */
  onReload?: () => void;
  /**
   * False while the text AI provider is Disabled (ADR 0016): the page shows
   * an empty state instead of the prompts. Defaults to true.
   */
  aiEnabled?: boolean;
  /** Opens Settings → AI; the empty state's action while AI is off. */
  onOpenAiSettings?: () => void;
}

export const AI_OFF_TITLE = "AI is turned off";
export const AI_OFF_DESCRIPTION =
  "Quick prompts run on the AI provider. Choose one to create and use prompts.";

type Editing = { kind: "edit"; name: string } | { kind: "new" } | null;

interface PendingSave {
  prompts: QuickPrompt[];
  action: "save" | "delete";
  /** Where the user acted: the editor keeps its draft on failure. */
  source: "editor" | "list";
  /** Prompt that shows the "Saved" tick on success. */
  name?: string;
}

const SUCCESS_CLEAR_MS = 4000;
const SAVED_TICK_MS = 3000;
const SAVE_TIMEOUT_MS = 10000;
const LOAD_TIMEOUT_MS = 5000;

const SCOPE_OPTIONS = [
  { value: "all", label: "All" },
  { value: "document", label: "Document" },
  { value: "selection", label: "Selection" },
];

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

/** The Quick prompts page; an empty state that links to AI settings while AI is off. */
export function QuickPromptsSection({
  aiEnabled = true,
  onOpenAiSettings,
  ...props
}: QuickPromptsSectionProps) {
  if (!aiEnabled) {
    return (
      <SettingsSection>
        <div className="ui-setting-group" data-testid="quick-prompts-ai-off">
          <EmptyState
            icon="sparkle"
            title={AI_OFF_TITLE}
            description={AI_OFF_DESCRIPTION}
            action={
              onOpenAiSettings
                ? { label: "Open AI settings", onClick: onOpenAiSettings }
                : undefined
            }
          />
        </div>
      </SettingsSection>
    );
  }
  return <QuickPromptsList {...props} />;
}

function QuickPromptsList({
  prompts,
  onSave,
  onImport,
  onExport,
  onReset,
  onReload,
}: QuickPromptsSectionProps) {
  const list = useMemo(() => prompts ?? [], [prompts]);
  const [editing, setEditing] = useState<Editing>(null);
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState<ScopeFilter>("all");
  const [status, setStatus] = useState<OperationStatus | null>(null);
  const [editorError, setEditorError] = useState<OperationStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [savedName, setSavedName] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(list.length > 0);
  const [loadError, setLoadError] = useState<OperationStatus | null>(null);

  const dirtyRef = useRef(false);
  const pendingRef = useRef<PendingSave | null>(null);
  const lastAttemptRef = useRef<PendingSave | null>(null);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  const statusTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  const tickTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );

  const setDirty = useCallback((dirty: boolean) => {
    dirtyRef.current = dirty;
  }, []);

  useEffect(() => {
    if (list.length > 0) setLoaded(true);
  }, [list.length]);

  // The panel owns the prompts and may hand over [] before the host answers,
  // so an empty list only counts as "no prompts" once a reply has been seen.
  const loading = !loaded && !loadError;
  useEffect(() => {
    if (!loading) return;
    const timer = setTimeout(
      () =>
        setLoadError(
          failureStatus("load", "The extension did not respond in time."),
        ),
      LOAD_TIMEOUT_MS,
    );
    return () => clearTimeout(timer);
  }, [loading]);

  const showSuccess = useCallback((next: OperationStatus) => {
    clearTimeout(statusTimerRef.current);
    setStatus(next);
    statusTimerRef.current = setTimeout(
      () => setStatus(null),
      SUCCESS_CLEAR_MS,
    );
  }, []);

  const showTick = useCallback((name: string) => {
    clearTimeout(tickTimerRef.current);
    setSavedName(name);
    tickTimerRef.current = setTimeout(() => setSavedName(null), SAVED_TICK_MS);
  }, []);

  const handleResult = useCallback(
    (result: OperationStatus) => {
      if (result.action === "load") {
        if (result.kind === "error") setLoadError(result);
        return;
      }
      if (result.action === "save" || result.action === "delete") {
        const pending = pendingRef.current;
        clearTimeout(saveTimerRef.current);
        pendingRef.current = null;
        if (pending?.source === "editor") {
          setBusy(false);
          if (result.kind === "success") {
            setEditorError(null);
            setEditing(null);
            if (pending.name) showTick(pending.name);
          } else {
            setEditorError(result);
          }
          return;
        }
        if (
          result.kind === "success" &&
          pending?.name &&
          result.action === "save"
        ) {
          showTick(pending.name);
          return;
        }
      }
      if (result.kind === "success") {
        showSuccess(result);
      } else {
        clearTimeout(statusTimerRef.current);
        setStatus(result);
      }
    },
    [showSuccess, showTick],
  );

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const data = event.data as { type?: unknown } | null;
      if (data?.type === MessageType.QUICK_PROMPTS_DATA) {
        setLoaded(true);
        setLoadError(null);
        return;
      }
      const next = statusFromMessage(data);
      if (next) handleResult(next);
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [handleResult]);

  useEffect(
    () => () => {
      clearTimeout(saveTimerRef.current);
      clearTimeout(statusTimerRef.current);
      clearTimeout(tickTimerRef.current);
    },
    [],
  );

  // A prompt can disappear under an open editor (reset, import, another window).
  useEffect(() => {
    if (
      editing?.kind === "edit" &&
      !busy &&
      loaded &&
      !list.some((p) => p.name === editing.name)
    ) {
      setEditing(null);
    }
  }, [editing, busy, loaded, list]);

  const send = useCallback(
    (pending: PendingSave) => {
      pendingRef.current = pending;
      lastAttemptRef.current = pending;
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = setTimeout(
        () =>
          handleResult(
            failureStatus(
              pending.action,
              "The extension did not respond in time.",
            ),
          ),
        SAVE_TIMEOUT_MS,
      );
      if (pending.source === "editor") {
        setBusy(true);
        setEditorError(null);
      } else {
        setStatus(null);
      }
      if (pending.action === "delete") onSave(pending.prompts, "delete");
      else onSave(pending.prompts);
    },
    [onSave, handleResult],
  );

  const requestDiscard = useCallback(async (): Promise<boolean> => {
    if (!dirtyRef.current) return true;
    return confirmDestructive({
      title: "Discard changes?",
      message: "Your edits to this prompt have not been saved.",
      confirmLabel: "Discard",
    });
  }, []);

  const closeEditor = useCallback(() => {
    setEditing(null);
    setEditorError(null);
  }, []);

  const startEditing = useCallback(
    async (name: string) => {
      if (!(await requestDiscard())) return;
      setEditorError(null);
      setEditing({ kind: "edit", name });
    },
    [requestDiscard],
  );

  const startCreating = useCallback(async () => {
    if (!(await requestDiscard())) return;
    setEditorError(null);
    setEditing({ kind: "new" });
  }, [requestDiscard]);

  const cancelEditing = useCallback(async () => {
    if (!(await requestDiscard())) return;
    closeEditor();
  }, [requestDiscard, closeEditor]);

  const saveFromEditor = useCallback(
    (draft: QuickPrompt) => {
      if (!editing) return;
      const next =
        editing.kind === "new"
          ? [...list, draft]
          : replacePrompt(list, editing.name, draft);
      send({
        prompts: next,
        action: "save",
        source: "editor",
        name: draft.name,
      });
    },
    [editing, list, send],
  );

  const visible = useMemo(
    () => filterPrompts(list, query, scope),
    [list, query, scope],
  );
  const visibleNames = useMemo(
    () => new Set(visible.map((p) => p.name)),
    [visible],
  );

  const toggleEnabled = (name: string, enabled: boolean) =>
    send({
      prompts: setPromptEnabled(list, name, enabled),
      action: "save",
      source: "list",
      name,
    });

  const move = (name: string, direction: MoveDirection) =>
    send({
      prompts: movePrompt(list, name, direction, visibleNames),
      action: "save",
      source: "list",
      name,
    });

  const duplicate = (name: string) => {
    const result = duplicatePrompt(list, name);
    if (result) {
      send({
        prompts: result.list,
        action: "save",
        source: "list",
        name: result.copyName,
      });
    }
  };

  const remove = async (prompt: QuickPrompt) => {
    const confirmed = await confirmDestructive({
      title: "Delete prompt?",
      message: isBuiltInPrompt(prompt)
        ? `"${prompt.name}" will be removed from your quick prompts. Reset to defaults brings it back.`
        : `"${prompt.name}" will be removed from your quick prompts. This cannot be undone.`,
      confirmLabel: "Delete",
    });
    if (!confirmed) return;
    if (editing?.kind === "edit" && editing.name === prompt.name) {
      closeEditor();
    }
    send({
      prompts: removePrompt(list, prompt.name),
      action: "delete",
      source: "list",
    });
  };

  const reset = async () => {
    const custom = list.filter((p) => !isBuiltInPrompt(p)).length;
    const lost =
      custom > 0
        ? `Your ${plural(custom, "custom prompt", "custom prompts")} and any edits to built-in prompts will be lost.`
        : "Any edits to built-in prompts will be lost.";
    const confirmed = await confirmDestructive({
      title: "Reset prompts to defaults?",
      message: `All ${plural(list.length, "prompt", "prompts")} will be replaced by the ${BUILT_IN_PROMPT_NAMES.length} built-in prompts. ${lost} This cannot be undone.`,
      confirmLabel: "Reset prompts",
    });
    if (!confirmed) return;
    closeEditor();
    setStatus(null);
    onReset();
  };

  const runImport = async () => {
    if (!(await requestDiscard())) return;
    closeEditor();
    setStatus(null);
    onImport();
  };

  const retry = (failed: OperationStatus) => {
    setStatus(null);
    switch (failed.action) {
      case "save":
      case "delete":
        if (lastAttemptRef.current) send(lastAttemptRef.current);
        break;
      case "import":
        onImport();
        break;
      case "export":
        onExport();
        break;
      case "reset":
        onReset();
        break;
      case "load":
        setLoadError(null);
        onReload?.();
        break;
    }
  };

  const editingPrompt =
    editing?.kind === "edit"
      ? list.find((p) => p.name === editing.name)
      : undefined;

  const menu = (
    <MenuButton
      label="More actions for quick prompts"
      items={[
        {
          type: "item",
          id: "import",
          label: "Import\u2026",
          icon: "cloud-download",
          onSelect: () => void runImport(),
        },
        {
          type: "item",
          id: "export",
          label: "Export\u2026",
          icon: "cloud-upload",
          onSelect: onExport,
        },
        {
          type: "item",
          id: "reset",
          label: "Reset to defaults\u2026",
          icon: "discard",
          danger: true,
          onSelect: () => void reset(),
        },
      ]}
    />
  );

  const hasPrompts = list.length > 0;
  const creatorOpen = editing?.kind === "new";

  const renderEditor = () =>
    editing && (editing.kind === "new" || editingPrompt) ? (
      <QuickPromptEditor
        key={editing.kind === "new" ? "new" : editing.name}
        initial={editing.kind === "new" ? EMPTY_QUICK_PROMPT : editingPrompt!}
        isNew={editing.kind === "new"}
        otherNames={list
          .map((p) => p.name)
          .filter((n) => editing.kind === "new" || n !== editing.name)}
        busy={busy}
        error={editorError}
        onSave={saveFromEditor}
        onCancel={cancelEditing}
        onDiscard={closeEditor}
        onDirtyChange={setDirty}
      />
    ) : null;

  let body;
  if (loadError) {
    body = (
      <InlineError
        message={loadError.text}
        reason={loadError.reason}
        hint={loadError.hint}
        onRetry={onReload ? () => retry(loadError) : undefined}
      />
    );
  } else if (loading) {
    body = <PanelStatus state="loading" title={"Loading prompts\u2026"} />;
  } else if (!hasPrompts) {
    body = creatorOpen ? (
      <div className="ui-setting-group">{renderEditor()}</div>
    ) : (
      <div className="ui-setting-group">
        <EmptyState
          icon="sparkle"
          title="No quick prompts yet"
          description="Create a prompt to run it from the AI menu in the toolbar or from the right-click menu."
        />
        <div className="ui-quick-prompts-empty-action">
          <Button
            variant="primary"
            iconStart="add"
            onClick={() => void startCreating()}
          >
            Create prompt
          </Button>
        </div>
      </div>
    );
  } else {
    body = (
      <div className="ui-setting-group" data-testid="quick-prompt-list">
        {creatorOpen ? renderEditor() : null}
        {visible.length === 0 ? (
          <EmptyState
            icon="search"
            title="No prompts match"
            description={`Nothing matches "${query.trim()}"${scope === "all" ? "" : ` in ${scope} prompts`}.`}
            action={{
              label: "Clear filter",
              onClick: () => {
                setQuery("");
                setScope("all");
              },
            }}
          />
        ) : (
          visible.map((prompt) =>
            editing?.kind === "edit" && editing.name === prompt.name ? (
              <div key={prompt.name}>{renderEditor()}</div>
            ) : (
              <QuickPromptCard
                key={prompt.name}
                prompt={prompt}
                saved={savedName === prompt.name}
                canMoveUp={canMovePrompt(list, prompt.name, "up", visibleNames)}
                canMoveDown={canMovePrompt(
                  list,
                  prompt.name,
                  "down",
                  visibleNames,
                )}
                onToggleEnabled={(on) => toggleEnabled(prompt.name, on)}
                onMove={(d) => move(prompt.name, d)}
                onEdit={() => void startEditing(prompt.name)}
                onDuplicate={() => duplicate(prompt.name)}
                onDelete={() => void remove(prompt)}
              />
            ),
          )
        )}
      </div>
    );
  }

  return (
    <SettingsSection>
      <p className="ui-quick-prompts-intro">
        Document prompts appear in the AI menu in the toolbar. Selection prompts
        appear in the right-click menu. Turn a prompt off to hide it without
        deleting it.
      </p>

      {!loading && !loadError ? (
        <div className="ui-quick-prompts-toolbar">
          {hasPrompts ? (
            <>
              <div className="ui-quick-prompts-filter">
                <Input
                  type="search"
                  aria-label="Filter prompts"
                  placeholder={"Filter prompts\u2026"}
                  value={query}
                  data-testid="quick-prompt-search"
                  onChange={(e) => setQuery(e.target.value)}
                />
                <SegmentedControl
                  label="Show prompts for"
                  options={SCOPE_OPTIONS}
                  value={scope}
                  size="sm"
                  onChange={(v) => setScope(v as ScopeFilter)}
                />
              </div>
              <span
                className="ui-quick-prompts-count"
                data-testid="quick-prompt-count"
              >
                {visible.length === list.length
                  ? plural(list.length, "prompt", "prompts")
                  : `${visible.length} of ${plural(list.length, "prompt", "prompts")}`}
              </span>
              <Button
                variant="primary"
                iconStart="add"
                disabled={creatorOpen}
                onClick={() => void startCreating()}
              >
                New prompt
              </Button>
            </>
          ) : (
            <span className="ui-quick-prompts-toolbar-spacer" />
          )}
          {menu}
        </div>
      ) : null}

      <div className="ui-quick-prompts-status" aria-live="polite">
        {status?.kind === "success" ? (
          <InlineStatus state="saved" message={status.text} />
        ) : null}
      </div>
      {status?.kind === "error" ? (
        <InlineError
          message={status.text}
          reason={status.reason}
          hint={status.hint}
          onRetry={() => retry(status)}
          onDismiss={() => setStatus(null)}
        />
      ) : null}

      {body}
    </SettingsSection>
  );
}

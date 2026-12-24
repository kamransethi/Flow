import { useCallback, useEffect, useState } from "react";
import { Button } from "../../../components/Button";
import { Field, Input, Select, Textarea } from "../../../components/Field";
import { InlineError } from "../../../components/InlineError";
import { UnsavedBar } from "../../../components/UnsavedBar";
import {
  showCodiconPickerWithCallback,
  isCodiconName,
} from "../../../utils/codiconPicker";
import {
  PROMPT_PLACEHOLDERS,
  hasPromptErrors,
  isPromptDirty,
  validatePromptDraft,
  type QuickPrompt,
} from "../../../../shared/quickPromptsModel";
import { SCOPE_WHERE } from "./QuickPromptCard";
import type { OperationStatus } from "./quickPromptsStatus";

export interface QuickPromptEditorProps {
  initial: QuickPrompt;
  /** True while creating: the primary reads "Create prompt". */
  isNew: boolean;
  /** Names of every other prompt, for the duplicate check. */
  otherNames: readonly string[];
  /** A save is in flight. */
  busy: boolean;
  /** The last save failed; the draft is kept so it can be retried. */
  error: OperationStatus | null;
  onSave: (draft: QuickPrompt) => void;
  /** Escape: the page asks first when the draft is dirty. */
  onCancel: () => void;
  /** Discard or Close: drops the draft without asking again. */
  onDiscard: () => void;
  onDirtyChange: (dirty: boolean) => void;
}

export function QuickPromptEditor({
  initial,
  isNew,
  otherNames,
  busy,
  error,
  onSave,
  onCancel,
  onDiscard,
  onDirtyChange,
}: QuickPromptEditorProps) {
  const [draft, setDraft] = useState<QuickPrompt>({ ...initial });
  const [touched, setTouched] = useState({ name: false, prompt: false });
  const dirty = isPromptDirty(draft, initial);
  const errors = validatePromptDraft(draft, otherNames);
  const invalid = hasPromptErrors(errors);

  useEffect(() => {
    onDirtyChange(dirty);
  }, [dirty, onDirtyChange]);
  useEffect(() => () => onDirtyChange(false), [onDirtyChange]);

  const setField = useCallback(
    <K extends keyof QuickPrompt>(key: K, value: QuickPrompt[K]) =>
      setDraft((prev) => ({ ...prev, [key]: value })),
    [],
  );

  const submit = () => {
    setTouched({ name: true, prompt: true });
    if (invalid || busy) return;
    onSave({ ...draft, name: draft.name.trim() });
  };

  const disabledReason = invalid
    ? (errors.name ?? errors.prompt)
    : "Change something to save";

  return (
    <div
      className="ui-quick-prompt-editor"
      data-testid="quick-prompt-editor"
      onKeyDown={(e) => {
        if (e.key === "Escape" && !e.defaultPrevented) {
          e.stopPropagation();
          onCancel();
        }
      }}
    >
      <div className="ui-quick-prompt-editor-row">
        <div className="ui-quick-prompt-editor-icon">
          <span className="ui-field-label">Icon</span>
          <Button
            title="Pick icon"
            aria-label="Pick icon"
            iconStart={isCodiconName(draft.icon) ? draft.icon : undefined}
            onClick={(e) => {
              showCodiconPickerWithCallback(
                e.currentTarget,
                (name) => setField("icon", name),
                "quickPrompts",
              );
            }}
          >
            {isCodiconName(draft.icon) ? null : draft.icon}
          </Button>
        </div>
        <Field
          label="Name"
          required
          className="ui-quick-prompt-editor-name"
          error={touched.name ? errors.name : undefined}
        >
          <Input
            placeholder="Summarize, Clarify, Shorten"
            value={draft.name}
            data-testid="quick-prompt-name"
            onChange={(e) => setField("name", e.target.value)}
            onBlur={() => setTouched((t) => ({ ...t, name: true }))}
          />
        </Field>
        <Field
          label="Where it appears"
          className="ui-quick-prompt-editor-scope"
          description={SCOPE_WHERE[draft.scope]}
        >
          <Select
            value={draft.scope}
            data-testid="quick-prompt-scope"
            onChange={(e) =>
              setField("scope", e.target.value as QuickPrompt["scope"])
            }
            options={[
              { value: "document", label: "Document (AI menu)" },
              { value: "selection", label: "Selection (right-click)" },
            ]}
          />
        </Field>
      </div>

      {draft.scope === "document" ? (
        <Field
          label="System prompt"
          description="Sets the AI's role. Optional."
        >
          <Textarea
            rows={2}
            value={draft.systemPrompt}
            placeholder="You are a document analysis assistant."
            onChange={(e) => setField("systemPrompt", e.target.value)}
          />
        </Field>
      ) : null}

      <Field
        label={draft.scope === "selection" ? "Instruction" : "Prompt"}
        required
        error={touched.prompt ? errors.prompt : undefined}
        description={
          <>
            <span data-testid="quick-prompt-length">
              {draft.prompt.length.toLocaleString()}{" "}
              {draft.prompt.length === 1 ? "character" : "characters"}
            </span>
            {". Placeholders: "}
            {PROMPT_PLACEHOLDERS.map((p, i) => (
              <span key={p}>
                {i > 0 ? ", " : null}
                <code>{p}</code>
              </span>
            ))}
            {draft.scope === "selection"
              ? ". The selected text is sent as the user message."
              : ". They are replaced before the request is sent."}
          </>
        }
      >
        <Textarea
          rows={5}
          value={draft.prompt}
          data-testid="quick-prompt-text"
          placeholder={
            draft.scope === "selection"
              ? "Convert the following text into a table:"
              : "Summarize this note in three bullet points."
          }
          onChange={(e) => setField("prompt", e.target.value)}
          onBlur={() => setTouched((t) => ({ ...t, prompt: true }))}
        />
      </Field>

      {error ? (
        <InlineError
          message={error.text}
          reason={error.reason}
          hint={error.hint}
          onRetry={submit}
        />
      ) : null}

      <UnsavedBar
        dirty={dirty}
        busy={busy}
        testId="quick-prompt-unsaved-bar"
        message={
          dirty
            ? isNew
              ? "This prompt is not created yet."
              : "Unsaved changes to this prompt."
            : isNew
              ? "Fill in the name and prompt to create it."
              : "No changes to this prompt yet."
        }
        primaryLabel={isNew ? "Create prompt" : "Save prompt"}
        busyLabel={"Saving\u2026"}
        primaryDisabled={invalid || (!isNew && !dirty)}
        primaryDisabledReason={disabledReason}
        discardLabel={dirty ? "Discard" : "Close"}
        discardDanger={dirty}
        onDiscard={onDiscard}
        onPrimary={submit}
      />
    </div>
  );
}

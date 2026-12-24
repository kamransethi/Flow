import { Fragment, useState, type ReactNode } from "react";
import { MessageType } from "../../../shared/messageTypes";
import {
  aiAvailability,
  type AiAvailability,
} from "../../../shared/aiAvailability";
import type {
  SettingDef,
  PageDef,
} from "../../../webview/settings/settingsPageDefs";
import { Button } from "../../components/Button";
import { Icon } from "../../components/Icon";
import { Input, NumberInput } from "../../components/Field";
import { Chip } from "../../components/Badge";
import {
  describeEndpointCheck,
  validateHttpUrl,
  type EndpointCheck,
} from "./connectionState";
import { ToneStatus } from "../../components/ToneStatus";
import { addListItems, formatCommaList, parseCommaList } from "./listSetting";
import { Slider } from "../../components/Slider";
import { SegmentedControl } from "../../components/SegmentedControl";
import { CUSTOM_PRESET, selectedPreset } from "./presetSetting";
import { SettingRow } from "../../components/SettingRow";
import {
  KnowledgeGraphStatsSection,
  SemanticSearchSection,
} from "./pages/IndexSections";
import {
  SectionHeading,
  SelectControl,
  SettingsGroup,
  SettingsSection,
  SettingsSwitchRow,
} from "./SettingsControls";
import {
  differsFromDefault,
  parseNumberInput,
  type SettingStatusMap,
} from "./settingStatus";
import { DoctorSection } from "./pages/DoctorSection";
import { AiConnectionSection } from "./pages/AiConnectionSection";
import type { QuickPrompt } from "../../../shared/quickPromptsModel";
import { QuickPromptsSection } from "./pages/QuickPromptsSection";
import { MoreSettingsSection } from "./MoreSettingsSection";
import { DebouncedTextInput } from "./DebouncedText";
import {
  useWorkspaceOverrideProps,
  type WorkspaceOverrideRowProps,
} from "./settingsOverrides";

interface SettingsPageRendererProps {
  page: PageDef;
  settings: Record<string, unknown>;
  onUpdateSetting: (key: string, value: unknown) => void;
  onBrowsePath: (
    key: string,
    pathType: "file" | "folder",
    filters?: Record<string, string[]>,
  ) => void;
  onAction: (type: string, payload?: Record<string, unknown>) => void;
  onNavigate?: (pageId: string) => void;
  onRunDoctorChecks: () => void;
  /** Result of the last write per setting key (Saved tick / inline error). */
  settingStatus?: SettingStatusMap;
  /** `undefined` while the host has not answered yet. */
  quickPrompts?: QuickPrompt[];
  onQuickPromptsSave?: (
    prompts: QuickPrompt[],
    action?: "save" | "delete",
  ) => void;
  onQuickPromptsReload?: () => void;
  onQuickPromptsImport?: () => void;
  onQuickPromptsExport?: () => void;
  onQuickPromptsReset?: () => void;
}

function isVisible(
  def: SettingDef,
  settings: Record<string, unknown>,
): boolean {
  if (!def.conditionalOn) return true;
  return settings[def.conditionalOn.key] === def.conditionalOn.value;
}

/** The AI switch from the connection settings the page holds (ADRs 0041, 0045). */
export function settingsAiAvailability(
  settings: Record<string, unknown>,
): AiAvailability {
  const text = (value: unknown) =>
    typeof value === "string" ? value : undefined;
  return aiAvailability({
    aiConnection: text(settings.aiConnection),
    llmVisionProvider: text(settings.llmVisionProvider),
  });
}

/** The reason a setting is disabled because its AI provider is off, if it is. */
function requirementReason(
  def: SettingDef,
  settings: Record<string, unknown>,
): string | undefined {
  if (!def.requires) return undefined;
  const ai = settingsAiAvailability(settings);
  const met = def.requires === "aiText" ? ai.text : ai.vision;
  return met ? undefined : def.disabledReason;
}

/**
 * The Ollama-compatible endpoint's Test connection button and status line,
 * from the shared connection-row state model (connectionState.ts).
 */
function useOllamaEndpointTest(
  settings: Record<string, unknown>,
  endpoint: string,
  onAction: (type: string, payload?: Record<string, unknown>) => void,
) {
  const check = settings._ollamaStatus as EndpointCheck | undefined;
  const canTest = endpoint.trim() !== "" && !validateHttpUrl(endpoint, "x");
  const view = describeEndpointCheck(check, endpoint, canTest);
  return {
    footer: (
      <div data-testid="reachability-ollamaEndpoint">
        <ToneStatus tone={view.status.tone}>{view.status.text}</ToneStatus>
      </div>
    ),
    trailing: (
      <Button
        disabled={!view.testEnabled}
        onClick={() => {
          onAction(MessageType.SETTINGS_CHECK_OLLAMA);
          onAction(MessageType.SETTINGS_FETCH_MODELS, {
            providerId: "ollama",
            modelsKey: "_ollamaModels",
          });
        }}
        aria-label="Test connection to the Ollama-compatible endpoint"
        data-testid="test-ollamaEndpoint"
      >
        {view.testLabel}
      </Button>
    ),
  };
}

/**
 * `NumberInput` keeps the typed text while focused, so an emptied field can
 * exist without writing NaN; only a valid number reaches the host, and on blur
 * the field shows the last valid value again with the error still visible.
 */
function NumberSettingRow({
  def,
  currentValue,
  onUpdateSetting,
  rowProps,
}: {
  def: SettingDef;
  currentValue: number;
  onUpdateSetting: (key: string, value: unknown) => void;
  rowProps: RowExtras;
}) {
  const [error, setError] = useState<string | null>(null);

  return (
    <SettingRow
      label={def.label}
      description={def.description}
      testId={`setting-${def.key}`}
      settingKey={def.key}
      validationError={error ?? undefined}
      {...rowProps}
      onReset={
        rowProps.onReset
          ? () => {
              setError(null);
              rowProps.onReset?.();
            }
          : undefined
      }
    >
      <NumberInput
        value={currentValue}
        min={def.min}
        max={def.max}
        step={def.step}
        aria-label={def.label}
        onValueChange={(_value, raw) => {
          const parsed = parseNumberInput(raw, def);
          if (parsed.ok) {
            setError(null);
            onUpdateSetting(def.key, parsed.value);
          } else {
            setError(parsed.message);
          }
        }}
      />
    </SettingRow>
  );
}

/**
 * An http(s) URL setting (UX review S-14): the typed text stays local, is
 * validated on blur (never per keystroke) and only a valid or cleared value
 * is written. The error sits under the field in the row's status slot.
 */
function UrlSettingRow({
  def,
  value,
  onUpdateSetting,
  rowProps,
  footer,
  trailing,
}: {
  def: SettingDef;
  value: string;
  onUpdateSetting: (key: string, value: unknown) => void;
  rowProps: RowExtras;
  footer?: ReactNode;
  trailing?: ReactNode;
}) {
  const [draft, setDraft] = useState(value);
  const [seen, setSeen] = useState(value);
  const [error, setError] = useState<string>();
  if (value !== seen) {
    setSeen(value);
    setDraft(value);
    setError(undefined);
  }

  return (
    <SettingRow
      label={def.label}
      description={def.description}
      testId={`setting-${def.key}`}
      settingKey={def.key}
      validationError={error}
      footer={footer}
      {...rowProps}
    >
      <div className="ui-setting-row-control-line">
        <Input
          type="url"
          value={draft}
          placeholder={def.placeholder ?? ""}
          aria-label={def.label}
          invalid={!!error}
          onChange={(e) => {
            setDraft(e.target.value);
            setError(undefined);
          }}
          onBlur={() => {
            const problem = validateHttpUrl(
              draft,
              def.placeholder || "https://example.com",
            );
            setError(problem);
            if (problem) return;
            const trimmed = draft.trim();
            if (trimmed !== draft) setDraft(trimmed);
            if (trimmed !== value) onUpdateSetting(def.key, trimmed);
          }}
        />
        {trailing}
      </div>
    </SettingRow>
  );
}

/** The endpoint URL row with Test connection (spec 129). */
function OllamaEndpointRow({
  def,
  value,
  settings,
  onUpdateSetting,
  onAction,
  rowProps,
}: {
  def: SettingDef;
  value: string;
  settings: Record<string, unknown>;
  onUpdateSetting: (key: string, value: unknown) => void;
  onAction: (type: string, payload?: Record<string, unknown>) => void;
  rowProps: RowExtras;
}) {
  const { footer, trailing } = useOllamaEndpointTest(settings, value, onAction);
  return (
    <UrlSettingRow
      def={def}
      value={value}
      onUpdateSetting={onUpdateSetting}
      rowProps={rowProps}
      footer={footer}
      trailing={trailing}
    />
  );
}

/**
 * A comma-separated setting edited as chips (UX review S-14). Enter, comma
 * or blur adds what was typed; each chip has a remove button. The value is
 * still stored as "a, b, c". An item that breaks the rule is not added and
 * the error shows under the field.
 */
function ListSettingRow({
  def,
  value,
  onUpdateSetting,
  rowProps,
}: {
  def: SettingDef;
  value: unknown;
  onUpdateSetting: (key: string, value: unknown) => void;
  rowProps: RowExtras;
}) {
  const items = parseCommaList(value);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string>();

  const write = (next: string[]) =>
    onUpdateSetting(def.key, formatCommaList(next));

  const commit = () => {
    if (!draft.trim()) return;
    const result = addListItems(items, draft, def.listItem);
    if (result.error) {
      setError(result.error);
      return;
    }
    setDraft("");
    setError(undefined);
    if (result.items.length !== items.length) write(result.items);
  };

  return (
    <SettingRow
      label={def.label}
      description={def.description}
      testId={`setting-${def.key}`}
      settingKey={def.key}
      validationError={error}
      controlWidth="wide"
      {...rowProps}
      onReset={
        rowProps.onReset
          ? () => {
              setError(undefined);
              setDraft("");
              rowProps.onReset?.();
            }
          : undefined
      }
    >
      <div
        className="settings-list-control"
        onMouseDown={(e) => {
          // Removing a chip must not blur the input first: that would commit
          // the typed text against the list the click is about to change.
          if ((e.target as Element).closest(".ui-chip-remove")) {
            e.preventDefault();
          }
        }}
      >
        {items.map((item) => (
          <Chip
            key={item}
            label={item}
            size="md"
            onRemove={() => write(items.filter((i) => i !== item))}
          />
        ))}
        <Input
          size="sm"
          className="settings-list-input"
          value={draft}
          placeholder={def.placeholder ?? "Add an item"}
          aria-label={`Add to ${def.label}`}
          invalid={!!error}
          onChange={(e) => {
            setDraft(e.target.value);
            setError(undefined);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === ",") {
              e.preventDefault();
              commit();
            }
          }}
          onBlur={commit}
        />
      </div>
    </SettingRow>
  );
}

type RowExtras = {
  status: SettingStatusMap[string] | undefined;
  modified: boolean;
  onReset: (() => void) | undefined;
} & WorkspaceOverrideRowProps;

function SettingControl({
  def,
  settings,
  onUpdateSetting,
  onBrowsePath,
  onAction,
  settingStatus,
}: {
  def: SettingDef;
  settings: Record<string, unknown>;
  onUpdateSetting: (key: string, value: unknown) => void;
  onBrowsePath: (
    key: string,
    pathType: "file" | "folder",
    filters?: Record<string, string[]>,
  ) => void;
  onAction: (type: string, payload?: Record<string, unknown>) => void;
  settingStatus?: SettingStatusMap;
}) {
  const currentValue = settings[def.key] ?? def.default;
  const modified = differsFromDefault(settings[def.key], def);
  const overrideProps = useWorkspaceOverrideProps(def.key);
  const rowProps: RowExtras = {
    status: settingStatus?.[def.key],
    modified,
    onReset: modified ? () => onUpdateSetting(def.key, def.default) : undefined,
    ...overrideProps,
  };
  const common = {
    label: def.label,
    description: def.description,
    testId: `setting-${def.key}`,
    settingKey: def.key,
    ...rowProps,
  };

  // Single generic control for every LLM provider's model picker (Copilot
  // text model, Ollama text model, Ollama vision model, and any future
  // provider). One rendering path instead of a bespoke control duplicated per
  // provider.
  if (def.type === "model-select") {
    const modelsKey = def.modelsKey ?? `_models_${def.key}`;
    const models = settings[modelsKey] as string[] | undefined;
    const modelsError = settings[`${modelsKey}Error`] as string | undefined;
    const labels = settings[`${modelsKey}Labels`] as
      Record<string, string> | undefined;
    const currentModel = String(currentValue ?? "");
    const hasKnownModels = Array.isArray(models) && models.length > 0;
    const modelOptions = [
      ...(def.emptyOptionLabel !== undefined
        ? [{ value: "", label: def.emptyOptionLabel }]
        : []),
      ...(models ?? []).map((m) => ({ value: m, label: labels?.[m] ?? m })),
    ];
    const isUnknownModel =
      hasKnownModels &&
      currentModel.trim() !== "" &&
      !(models as string[]).includes(currentModel);

    return (
      <SettingRow
        {...common}
        footer={
          <>
            {models === undefined && !modelsError && (
              <p className="ui-setting-note">
                Click Refresh to load available models.
              </p>
            )}
            {modelsError && <p className="ui-setting-note">{modelsError}</p>}
            {Array.isArray(models) && models.length === 0 && !modelsError && (
              <p className="ui-setting-note">No models found.</p>
            )}
            {isUnknownModel && (
              <p
                className="ui-setting-note ui-setting-note-warning"
                data-testid={`warning-${def.key}`}
              >
                <Icon name="warning" size={14} /> &quot;{currentModel}&quot; is
                not in the list of available models. Requests may silently fall
                back to a different model.
              </p>
            )}
          </>
        }
      >
        <div className="ui-setting-row-control-line">
          {hasKnownModels ? (
            <SelectControl
              value={currentModel}
              onValueChange={(val) => onUpdateSetting(def.key, val)}
              options={modelOptions}
              testId={`select-${def.key}`}
              ariaLabel={def.label}
            />
          ) : (
            <DebouncedTextInput
              value={currentModel}
              placeholder={def.placeholder ?? ""}
              aria-label={def.label}
              onCommit={(val) => onUpdateSetting(def.key, val)}
            />
          )}
          <Button
            onClick={() =>
              onAction(MessageType.SETTINGS_FETCH_MODELS, {
                providerId: def.providerId ?? "",
                modelsKey,
              })
            }
            aria-label={`Refresh ${def.label} list`}
          >
            Refresh
          </Button>
        </div>
      </SettingRow>
    );
  }

  if (def.type === "toggle") {
    return (
      <SettingsSwitchRow
        label={def.label}
        description={def.description}
        checked={!!currentValue}
        onChange={(val) => onUpdateSetting(def.key, val)}
        testId={common.testId}
        settingKey={def.key}
        {...rowProps}
        disabledReason={requirementReason(def, settings)}
      />
    );
  }

  if (def.type === "select") {
    return (
      <SettingRow {...common}>
        <SelectControl
          value={String(currentValue ?? "")}
          onValueChange={(val) => onUpdateSetting(def.key, val)}
          options={def.options ?? []}
          testId={`select-${def.key}`}
          ariaLabel={def.label}
        />
      </SettingRow>
    );
  }

  if (def.type === "text" && def.format === "list") {
    return (
      <ListSettingRow
        def={def}
        value={currentValue}
        onUpdateSetting={onUpdateSetting}
        rowProps={rowProps}
      />
    );
  }

  if (def.type === "text" && def.format === "url") {
    if (def.key === "ollamaEndpoint") {
      return (
        <OllamaEndpointRow
          def={def}
          value={String(currentValue ?? "")}
          settings={settings}
          onUpdateSetting={onUpdateSetting}
          onAction={onAction}
          rowProps={rowProps}
        />
      );
    }
    return (
      <UrlSettingRow
        def={def}
        value={String(currentValue ?? "")}
        onUpdateSetting={onUpdateSetting}
        rowProps={rowProps}
      />
    );
  }

  if (def.type === "text" || def.type === "checkable-text") {
    return (
      <SettingRow {...common}>
        <div className="ui-setting-row-control-line">
          <DebouncedTextInput
            value={String(currentValue ?? "")}
            placeholder={def.placeholder ?? ""}
            aria-label={def.label}
            onCommit={(val) => onUpdateSetting(def.key, val)}
          />
        </div>
      </SettingRow>
    );
  }

  if (def.type === "number") {
    return (
      <NumberSettingRow
        def={def}
        currentValue={Number(currentValue ?? def.default ?? 0)}
        onUpdateSetting={onUpdateSetting}
        rowProps={rowProps}
      />
    );
  }

  if (def.type === "slider") {
    const numVal = Number(currentValue ?? def.default ?? 0);
    const presets = def.presets ?? [];
    const chosen = selectedPreset(numVal, presets);
    return (
      <SettingRow {...common}>
        {presets.length > 0 && (
          <SegmentedControl
            label={`${def.label} presets`}
            size="sm"
            value={chosen}
            options={[
              ...presets.map((p) => ({
                value: String(p.value),
                label: p.label,
              })),
              // Only offered while the stored value matches no preset.
              ...(chosen === CUSTOM_PRESET
                ? [{ value: CUSTOM_PRESET, label: "Custom" }]
                : []),
            ]}
            onChange={(v) => {
              if (v !== CUSTOM_PRESET) onUpdateSetting(def.key, Number(v));
            }}
          />
        )}
        <Slider
          value={numVal}
          min={def.min ?? 0}
          max={def.max ?? 100}
          step={def.step}
          aria-label={def.label}
          onChange={(v) => onUpdateSetting(def.key, v)}
        />
      </SettingRow>
    );
  }

  if (def.type === "path") {
    const pathValue = String(currentValue ?? "");
    return (
      <SettingRow {...common}>
        <div className="ui-setting-row-control-line">
          <DebouncedTextInput
            value={pathValue}
            placeholder={def.placeholder ?? ""}
            aria-label={def.label}
            onCommit={(val) => onUpdateSetting(def.key, val.trim())}
          />
          {!def.hideBrowse && (
            <Button
              onClick={() =>
                onBrowsePath(def.key, def.pathType ?? "file", def.filters)
              }
              aria-label={`Browse for ${def.label}`}
            >
              Browse
            </Button>
          )}
          {pathValue !== "" && (
            <Button
              variant="ghost"
              onClick={() => onUpdateSetting(def.key, "")}
              aria-label={`Clear ${def.label}`}
            >
              Clear
            </Button>
          )}
        </div>
      </SettingRow>
    );
  }

  if (def.type === "readonly") {
    return (
      <SettingRow {...common}>
        <Input
          value={String(currentValue ?? "")}
          placeholder={def.placeholder ?? ""}
          readOnly
          aria-label={def.label}
        />
      </SettingRow>
    );
  }

  if (def.type === "action") {
    return (
      <SettingRow {...common}>
        <Button
          onClick={() => onAction(def.actionType ?? "", { key: def.key })}
          aria-label={def.actionLabel ?? "Action"}
        >
          {def.actionLabel ?? "Execute"}
        </Button>
      </SettingRow>
    );
  }

  return null;
}

const GROUP_SECTIONS = {
  knowledgeGraph: KnowledgeGraphStatsSection,
  semanticSearch: SemanticSearchSection,
} as const;

export function SettingsPageRenderer({
  page,
  settings,
  onUpdateSetting,
  onBrowsePath,
  onAction,
  onNavigate,
  onRunDoctorChecks,
  settingStatus,
  quickPrompts,
  onQuickPromptsSave,
  onQuickPromptsReload,
  onQuickPromptsImport,
  onQuickPromptsExport,
  onQuickPromptsReset,
}: SettingsPageRendererProps) {
  return (
    <div className="ui-setting-page" data-testid={`settings-page-${page.id}`}>
      <header className="ui-page-intro">
        <h2 className="ui-page-intro-title">{page.title}</h2>
        {page.description && (
          <p className="ui-page-intro-description">{page.description}</p>
        )}
      </header>
      {page.id === "ai" && (
        <AiConnectionSection
          settings={settings}
          onAction={onAction}
          renderSetting={(def) => (
            <SettingControl
              key={def.key}
              def={def}
              settings={settings}
              onUpdateSetting={onUpdateSetting}
              onBrowsePath={onBrowsePath}
              onAction={onAction}
              settingStatus={settingStatus}
            />
          )}
        />
      )}
      {page.groups.map((group) => {
        const visibleItems = group.items.filter((item) =>
          isVisible(item, settings),
        );
        if (visibleItems.length === 0) return null;
        const SectionComponent = group.section
          ? GROUP_SECTIONS[group.section]
          : undefined;
        return (
          <Fragment key={group.title}>
            <SettingsSection>
              <SectionHeading title={group.title} />
              <SettingsGroup>
                {visibleItems.map((def) => {
                  return (
                    <SettingControl
                      key={def.key}
                      def={def}
                      settings={settings}
                      onUpdateSetting={onUpdateSetting}
                      onBrowsePath={onBrowsePath}
                      onAction={onAction}
                      settingStatus={settingStatus}
                    />
                  );
                })}
              </SettingsGroup>
            </SettingsSection>
            {SectionComponent && (
              <SectionComponent settings={settings} onAction={onAction} />
            )}
          </Fragment>
        );
      })}
      {page.id === "quick-prompts" && onQuickPromptsSave && (
        <QuickPromptsSection
          prompts={quickPrompts}
          onReload={onQuickPromptsReload}
          onSave={onQuickPromptsSave}
          onImport={onQuickPromptsImport ?? (() => {})}
          onExport={onQuickPromptsExport ?? (() => {})}
          onReset={onQuickPromptsReset ?? (() => {})}
          aiEnabled={settingsAiAvailability(settings).text}
          onOpenAiSettings={onNavigate ? () => onNavigate("ai") : undefined}
        />
      )}
      {page.id === "doctor" && (
        <DoctorSection
          settings={settings}
          onRunDoctorChecks={onRunDoctorChecks}
        />
      )}
      <MoreSettingsSection
        pageId={page.id}
        settings={settings}
        onUpdateSetting={onUpdateSetting}
      />
    </div>
  );
}

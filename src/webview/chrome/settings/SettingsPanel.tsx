import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as indexPage from "./indexPageState";
import type { QuickPrompt } from "../../../shared/quickPromptsModel";
import { MessageType } from "../../../shared/messageTypes";
import {
  normalizeSettingsTarget,
  type SettingOverrideScope,
  type SettingsTarget,
} from "../../../shared/settingsPages";
import { pages } from "../../../webview/settings/settingsPageDefs";
import {
  buildSettingsSearchIndex,
  groupResultsByPage,
  pageForSettingKey,
  searchSettings,
  type SettingSearchResult,
} from "../../settings/settingsSearch";
import { getVscodeApi as vscodeBridge } from "../../utils/vscodeApi";
import { IconButton } from "../../components/IconButton";
import { SettingsBodyNav } from "./SettingsBodyNav";
import { SettingsPageRenderer } from "./SettingsPageRenderer";
import {
  SettingsSearchField,
  SettingsSearchResults,
  focusSearchInput,
} from "./SettingsSearch";
import { confirmDestructive } from "./confirmDestructive";
import { revealAnchor } from "./settingsAnchor";
import { resetWorkspaceOverride } from "./settingsMessaging";
import {
  resolveInitialPage,
  writeLastSettingsPage,
} from "./settingsNavigation";
import { SettingsOverridesProvider } from "./settingsOverrides";
import {
  SAVED_TICK_MS,
  applyUpdateResult,
  clearSettingStatus,
  normalizeSettingKey,
  type SettingStatusMap,
} from "./settingStatus";
import {
  SettingsDirtyProvider,
  useSettingsNavigationGuard,
} from "./settingsDirtyGuard";
import "./settings.css";

interface SettingsPanelProps {
  onClose: () => void;
  /** Page and setting to show on mount (and again whenever `openId` changes). */
  target?: SettingsTarget;
  /** Changes on every open of a panel that stays mounted (the overlay). */
  openId?: number;
  /** False while the overlay is hidden; keeps its shortcuts out of the editor. */
  isOpen?: boolean;
}

const PAGE_IDS = pages.map((p) => p.id);
const SEARCH_INDEX = buildSettingsSearchIndex(pages);
const SETTINGS_REFRESH_DELAY_MS = 200;

function labelForKey(key: string): string {
  return (
    SEARCH_INDEX.find((e) => e.kind === "setting" && e.key === key)?.label ??
    key
  );
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)
  );
}

interface PendingAnchor {
  page: string;
  key: string;
}

function initialPageFor(target: SettingsTarget | undefined): string {
  const anchorPage = target?.anchor
    ? pageForSettingKey(SEARCH_INDEX, target.anchor)
    : undefined;
  return resolveInitialPage(target, PAGE_IDS, anchorPage);
}

export const SettingsPanel = memo(function SettingsPanel({
  onClose,
  target,
  openId = 0,
  isOpen = true,
}: SettingsPanelProps) {
  const [activePage, setActivePage] = useState(() => initialPageFor(target));
  const { requestNavigate, providerValue } = useSettingsNavigationGuard(
    activePage,
    setActivePage,
  );
  const [query, setQuery] = useState("");
  const [focusFirstSignal, setFocusFirstSignal] = useState(0);
  const [pendingAnchor, setPendingAnchor] = useState<PendingAnchor | null>(
    () =>
      target?.anchor
        ? { page: initialPageFor(target), key: target.anchor }
        : null,
  );
  const [overrides, setOverrides] = useState<
    Record<string, SettingOverrideScope>
  >({});
  const [overrideValues, setOverrideValues] = useState<Record<string, unknown>>(
    {},
  );
  const searchRootRef = useRef<HTMLDivElement>(null);
  const mainRef = useRef<HTMLDivElement>(null);
  const [settings, setSettings] = useState<Record<string, unknown>>({});
  const [isLoaded, setIsLoaded] = useState(false);
  const [quickPrompts, setQuickPrompts] = useState<QuickPrompt[] | undefined>(
    undefined,
  );
  const panelRef = useRef<HTMLDivElement>(null);
  const [settingStatus, setSettingStatus] = useState<SettingStatusMap>({});
  const savedTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  useEffect(() => {
    const timers = savedTimers.current;
    return () => timers.forEach((t) => clearTimeout(t));
  }, []);

  const refreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const navigateRef = useRef<(next: SettingsTarget) => void>(() => {});

  const requestAllSettings = useCallback(() => {
    vscodeBridge()?.postMessage({ type: MessageType.SETTINGS_GET_ALL });
  }, []);

  const scheduleRefresh = useCallback(() => {
    if (refreshTimer.current) clearTimeout(refreshTimer.current);
    refreshTimer.current = setTimeout(
      requestAllSettings,
      SETTINGS_REFRESH_DELAY_MS,
    );
  }, [requestAllSettings]);

  useEffect(
    () => () => {
      if (refreshTimer.current) clearTimeout(refreshTimer.current);
    },
    [],
  );

  // Load settings on mount
  useEffect(() => {
    requestAllSettings();

    function handleMessage(event: MessageEvent) {
      const msg = event.data as Record<string, unknown>;
      if (msg?.type === MessageType.SETTINGS_ALL_DATA) {
        // Merge: a refresh must not wipe the transient "_" state (model lists, stats).
        setSettings((prev) => ({
          ...prev,
          ...((msg.settings as Record<string, unknown>) ?? {}),
        }));
        setOverrides(
          (msg.overrides as Record<string, SettingOverrideScope>) ?? {},
        );
        setOverrideValues(
          (msg.overrideValues as Record<string, unknown>) ?? {},
        );
        setIsLoaded(true);
      }
      if (msg?.type === MessageType.SETTINGS_NAVIGATE) {
        const next = normalizeSettingsTarget(msg);
        navigateRef.current(next);
      }
      if (msg?.type === MessageType.SETTINGS_UPDATE) {
        // The editor webview announces config changes made anywhere (overlay only).
        scheduleRefresh();
      }
      if (msg?.type === MessageType.SETTINGS_OLLAMA_STATUS) {
        setSettings((prev) => ({
          ...prev,
          _ollamaStatus: {
            checking: false,
            available: msg.available === true,
            endpoint: msg.endpoint,
            error: msg.error,
          },
        }));
      }
      if (msg?.type === MessageType.SETTINGS_AI_HOST) {
        setSettings((prev) => ({
          ...prev,
          _aiHost: { agent: msg.agent, label: msg.label },
        }));
      }
      if (msg?.type === MessageType.SETTINGS_UPDATE_RESULT) {
        const result = msg as { key: string; ok: boolean; error?: string };
        const rowKey = normalizeSettingKey(result.key);
        setSettingStatus((prev) => applyUpdateResult(prev, result));
        const pending = savedTimers.current.get(rowKey);
        if (pending) clearTimeout(pending);
        if (result.ok) {
          savedTimers.current.set(
            rowKey,
            setTimeout(() => {
              savedTimers.current.delete(rowKey);
              setSettingStatus((prev) =>
                prev[rowKey]?.state === "saved"
                  ? clearSettingStatus(prev, rowKey)
                  : prev,
              );
            }, SAVED_TICK_MS),
          );
        }
      }
      if (msg?.type === MessageType.SETTINGS_MODELS_RESULT) {
        const modelsKey = msg.modelsKey as string;
        setSettings((prev) => ({
          ...prev,
          [modelsKey]: msg.models,
          [`${modelsKey}Labels`]: msg.labels,
          [`${modelsKey}Error`]: msg.error,
        }));
      }
      if (msg?.type === MessageType.SETTINGS_BROWSE_PATH_RESULT) {
        const { settingKey, path } = msg as {
          settingKey: string;
          path: string;
        };
        if (settingKey && path) {
          setSettings((prev) => ({ ...prev, [settingKey]: path }));
        }
      }
      const indexUpdate = indexPage.indexPageUpdate(msg);
      if (indexUpdate) setSettings(indexUpdate);
      if (msg?.type === MessageType.QUICK_PROMPTS_DATA) {
        const arr = msg.prompts;
        if (Array.isArray(arr)) setQuickPrompts(arr as QuickPrompt[]);
      }
      if (msg?.type === MessageType.QUICK_PROMPTS_SAVED) {
        // re-fetch to stay in sync
        vscodeBridge()?.postMessage({ type: MessageType.QUICK_PROMPTS_GET });
      }
      if (msg?.type === MessageType.DOCTOR_CHECKS_RESULT) {
        const { results } = msg as { results: unknown[] };
        setSettings((prev) => ({
          ...prev,
          _doctorResults: results,
          _doctorRunning: false,
        }));
      }
    }

    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, [requestAllSettings, scheduleRefresh]);

  // Keyboard shortcuts
  useEffect(() => {
    if (!isOpen) return;
    function handleEscape(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      // An open confirmation dialog owns Escape.
      if (document.querySelector("dialog[open]")) return;
      e.preventDefault();
      onClose();
    }
    function handleSearchShortcut(e: KeyboardEvent) {
      const wantsSearch =
        ((e.ctrlKey || e.metaKey) &&
          !e.altKey &&
          e.key.toLowerCase() === "f") ||
        (e.key === "/" &&
          !e.ctrlKey &&
          !e.metaKey &&
          !e.altKey &&
          !isEditableTarget(e.target));
      if (!wantsSearch) return;
      // Capture phase keeps the editor's own find from opening behind the overlay.
      e.preventDefault();
      e.stopPropagation();
      focusSearchInput(searchRootRef);
    }
    document.addEventListener("keydown", handleEscape);
    document.addEventListener("keydown", handleSearchShortcut, true);
    return () => {
      document.removeEventListener("keydown", handleEscape);
      document.removeEventListener("keydown", handleSearchShortcut, true);
    };
  }, [onClose, isOpen]);

  // Auto-focus panel
  useEffect(() => {
    if (isOpen) panelRef.current?.focus();
  }, [isOpen]);

  // Request live stats when switching pages
  useEffect(() => {
    if (activePage === "ai") {
      // Model lists load in AiConnectionSection for the chosen connection
      // only, so a Disabled connection probes nothing (ADR 0016).
      vscodeBridge()?.postMessage({ type: MessageType.SETTINGS_GET_AI_HOST });
    } else if (activePage === "indexer") {
      indexPage.requestSemanticStatus();
      vscodeBridge()?.postMessage({
        type: MessageType.SETTINGS_INDEXER_GET_STATS,
      });
    } else if (activePage === "quick-prompts") {
      vscodeBridge()?.postMessage({ type: MessageType.QUICK_PROMPTS_GET });
    } else if (activePage === "doctor") {
      setSettings((prev) => ({ ...prev, _doctorRunning: true }));
      vscodeBridge()?.postMessage({ type: MessageType.DOCTOR_RUN_CHECKS });
    }
  }, [activePage]);

  const handleBrowsePath = useCallback(
    (
      settingKey: string,
      pathType: "file" | "folder",
      filters?: Record<string, string[]>,
    ) => {
      vscodeBridge()?.postMessage({
        type: MessageType.SETTINGS_BROWSE_PATH,
        settingKey,
        pathType,
        filters,
      });
    },
    [],
  );

  const updateSetting = useCallback((key: string, value: unknown) => {
    setSettings((prev) => ({ ...prev, [key]: value }));
    setSettingStatus((prev) => clearSettingStatus(prev, key));
    vscodeBridge()?.postMessage({
      type: MessageType.UPDATE_SETTING,
      key,
      value,
    });
    if (key === indexPage.SEMANTIC_ENABLED_KEY) {
      indexPage.requestSemanticStatusSoon();
    }
  }, []);
  indexPage.useSemanticStatusPolling(activePage, settings);

  const postAction = useCallback(
    (type: string, payload: Record<string, unknown> = {}) => {
      if (type === MessageType.SETTINGS_CHECK_OLLAMA) {
        setSettings((prev) => ({ ...prev, _ollamaStatus: { checking: true } }));
      }
      if (type === MessageType.SETTINGS_INDEXER_REBUILD) {
        setSettings((prev) => ({
          ...prev,
          _indexerRebuilding: true,
          _indexerRebuildResult: null,
        }));
      }
      vscodeBridge()?.postMessage({ type, ...payload });
    },
    [],
  );

  const goTo = useCallback(
    (next: SettingsTarget) => {
      const page =
        next.page ??
        (next.anchor
          ? pageForSettingKey(SEARCH_INDEX, next.anchor)
          : undefined);
      setQuery("");
      setPendingAnchor(
        next.anchor ? { page: page ?? activePage, key: next.anchor } : null,
      );
      if (page) void requestNavigate(page);
    },
    [activePage, requestNavigate],
  );
  navigateRef.current = goTo;

  // A panel that stays mounted (the overlay) is told to open again.
  const lastOpenId = useRef(openId);
  useEffect(() => {
    if (openId === lastOpenId.current) return;
    lastOpenId.current = openId;
    requestAllSettings();
    setQuery("");
    if (target?.page || target?.anchor) goTo(target);
  }, [openId, target, goTo, requestAllSettings]);

  useEffect(() => {
    writeLastSettingsPage(activePage);
  }, [activePage]);

  // The highlight outlives the reveal effect, which re-runs when the anchor clears.
  const clearHighlight = useRef<(() => void) | null>(null);
  useEffect(() => () => clearHighlight.current?.(), []);

  // Scroll to the requested row once its page has rendered.
  useEffect(() => {
    const root = mainRef.current;
    if (
      !pendingAnchor ||
      !isLoaded ||
      query.trim() ||
      pendingAnchor.page !== activePage ||
      !root
    ) {
      return;
    }
    clearHighlight.current?.();
    clearHighlight.current = revealAnchor(root, pendingAnchor.key);
    setPendingAnchor(null);
  }, [pendingAnchor, isLoaded, query, activePage]);

  const requestResetOverride = useCallback(
    async (key: string, scope: SettingOverrideScope) => {
      const where =
        scope === "workspaceFolder" ? "workspace folder" : "workspace";
      const confirmed = await confirmDestructive({
        title: "Reset workspace override?",
        message: `This ${where} stores its own value for \u201c${labelForKey(key)}\u201d. Resetting removes it, so the ${where} uses your user setting again.`,
        confirmLabel: "Reset override",
      });
      if (confirmed) resetWorkspaceOverride(key);
    },
    [],
  );

  const searchResults = useMemo(
    () => searchSettings(SEARCH_INDEX, query),
    [query],
  );
  const searchGroups = useMemo(
    () => groupResultsByPage(searchResults, pages),
    [searchResults],
  );
  const searching = query.trim() !== "";

  const selectResult = useCallback(
    (result: SettingSearchResult) => {
      const { entry } = result;
      goTo({
        page: entry.pageId as SettingsTarget["page"],
        ...(entry.kind === "setting" ? { anchor: entry.key } : {}),
      });
    },
    [goTo],
  );

  const currentPage = pages.find((p) => p.id === activePage) ?? pages[0];

  return (
    <div
      ref={panelRef}
      tabIndex={-1}
      className="settings-panel"
      aria-modal="true"
      aria-label="Settings"
      role="dialog"
    >
      <div className="ui-page-header settings-header">
        <h1 className="ui-page-header-title">Settings</h1>
        <SettingsSearchField
          value={query}
          onChange={setQuery}
          rootRef={searchRootRef}
          onSubmit={() => {
            const first = searchResults[0];
            if (first) selectResult(first);
          }}
          onArrowDown={() => setFocusFirstSignal((n) => n + 1)}
        />
        <IconButton icon="close" label="Close settings" onClick={onClose} />
      </div>

      <div className="settings-body">
        <SettingsBodyNav
          pages={pages}
          activePage={activePage}
          onSelect={(id) => {
            setQuery("");
            void requestNavigate(id);
          }}
        />
        <div className="settings-main" ref={mainRef}>
          {searching && (
            <SettingsSearchResults
              query={query}
              groups={searchGroups}
              onSelect={selectResult}
              onClear={() => setQuery("")}
              focusFirstSignal={focusFirstSignal}
            />
          )}
          {/* Stays mounted while searching so an unsaved draft is not lost. */}
          {isLoaded && currentPage ? (
            <div className="settings-page-slot" hidden={searching}>
              <SettingsDirtyProvider value={providerValue}>
                <SettingsOverridesProvider
                  overrides={overrides}
                  values={overrideValues}
                  requestReset={requestResetOverride}
                >
                  <SettingsPageRenderer
                    page={currentPage}
                    settings={settings}
                    settingStatus={settingStatus}
                    onUpdateSetting={updateSetting}
                    onBrowsePath={handleBrowsePath}
                    onAction={postAction}
                    onNavigate={(id) => void requestNavigate(id)}
                    onRunDoctorChecks={() => {
                      setSettings((prev) => ({
                        ...prev,
                        _doctorRunning: true,
                      }));
                      postAction(MessageType.DOCTOR_RUN_CHECKS);
                    }}
                    quickPrompts={quickPrompts}
                    onQuickPromptsSave={(prompts, action) => {
                      vscodeBridge()?.postMessage({
                        type: MessageType.QUICK_PROMPTS_SAVE,
                        prompts,
                        action,
                      });
                    }}
                    onQuickPromptsReload={() => {
                      vscodeBridge()?.postMessage({
                        type: MessageType.QUICK_PROMPTS_GET,
                      });
                    }}
                    onQuickPromptsImport={() => {
                      vscodeBridge()?.postMessage({
                        type: MessageType.QUICK_PROMPTS_IMPORT,
                      });
                    }}
                    onQuickPromptsExport={() => {
                      vscodeBridge()?.postMessage({
                        type: MessageType.QUICK_PROMPTS_EXPORT,
                      });
                    }}
                    onQuickPromptsReset={() => {
                      vscodeBridge()?.postMessage({
                        type: MessageType.QUICK_PROMPTS_RESET,
                      });
                    }}
                  />
                </SettingsOverridesProvider>
              </SettingsDirtyProvider>
            </div>
          ) : (
            !searching && (
              <div className="settings-loading">Loading settings…</div>
            )
          )}
        </div>
      </div>
    </div>
  );
});

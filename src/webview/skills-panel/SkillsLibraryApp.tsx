/**
 * SkillsLibraryApp.tsx — the Skills Library panel (spec 157): browse the
 * Best Skills catalog by category, read a skill, and add, update or remove it.
 * State comes whole from the host (`SKILLS_SNAPSHOT`); the webview only
 * filters, renders and posts requests. Success feedback is the host's
 * status flash, so nothing here toasts.
 */

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { Button } from "../components/Button";
import { EmptyState } from "../components/EmptyState";
import { IconButton } from "../components/IconButton";
import { InlineError } from "../components/InlineError";
import { SearchField } from "../components/SearchField";
import {
  MessageType,
  postTypedMessage,
  type HostToWebviewPayloadMap,
} from "../../shared/messageTypes";
import type {
  CatalogSkill,
  InstalledSkill,
  SkillDetail,
  SkillsSnapshot,
} from "../../shared/skillsLibrary";
import type {
  SkillAddPayload,
  SkillOpResultPayload,
} from "../../shared/payloads/skillsPayloads";
import { CategoryRail, INSTALLED_VIEW } from "./CategoryRail";
import { SkillBanners, SkillFilterRow } from "./FilterBar";
import { InstalledView } from "./InstalledView";
import {
  openAddSourceDialog,
  openManageSourcesDialog,
  resolveSourceResult,
} from "./SourceDialogs";
import { SkillCard } from "./SkillCard";
import {
  SkillDetailPane,
  versionChoices,
  type AddTargetKind,
  type DetailTab,
} from "./SkillDetail";
import {
  NO_FLOW,
  SkillFlowDialogs,
  type RetryAction,
  type SkillFlow,
} from "./SkillFlowDialogs";
import type { AddRequest } from "./AddSkillDialog";
import {
  ALL_CATEGORIES,
  EMPTY_FILTERS,
  badgeFacts,
  categoryCounts,
  effectiveFilters,
  filterSkills,
  freshnessText,
  hasActiveFilters,
  inCategory,
  installedFor,
  installedSummaryText,
  isHighRisk,
  isOpenableUrl,
  nextRequestId,
  skillCountText,
  sortProductionFirst,
  type SkillFilters,
} from "./skillsModel";

export const OFFLINE_ADD_REASON =
  "Can't reach GitHub. Adding skills is paused.";
const SEARCH_DEBOUNCE_MS = 150;
const SAVE_FILTERS_DEBOUNCE_MS = 300;
const SEARCH_ID = "skills-search";

type HostMessage =
  | ({ type: typeof MessageType.SKILLS_SNAPSHOT } & SkillsSnapshot)
  | ({ type: typeof MessageType.SKILLS_DETAIL } & SkillDetail)
  | ({ type: typeof MessageType.SKILLS_OP_RESULT } & SkillOpResultPayload)
  | { type: typeof MessageType.SKILLS_OPEN_ADD_SOURCE }
  | ({
      type: typeof MessageType.SKILLS_PROGRESS;
    } & HostToWebviewPayloadMap[typeof MessageType.SKILLS_PROGRESS]);

function openUrl(url: string): void {
  if (isOpenableUrl(url))
    postTypedMessage(MessageType.SKILLS_OPEN_URL, { url });
}

/** Move focus between grid cards with the arrow keys. */
function moveInGrid(event: KeyboardEvent<HTMLDivElement>): void {
  const grid = event.currentTarget.closest("[role=grid]");
  const cards = Array.from(
    grid?.querySelectorAll<HTMLElement>("[role=gridcell]") ?? [],
  );
  const index = cards.indexOf(event.currentTarget);
  if (index < 0) return;
  const top = cards[0]?.offsetTop ?? 0;
  const columns = Math.max(1, cards.filter((c) => c.offsetTop === top).length);
  const step: Record<string, number> = {
    ArrowRight: 1,
    ArrowLeft: -1,
    ArrowDown: columns,
    ArrowUp: -columns,
  };
  let next: number | null = null;
  if (event.key in step) next = index + step[event.key];
  else if (event.key === "Home") next = 0;
  else if (event.key === "End") next = cards.length - 1;
  if (next === null) return;
  event.preventDefault();
  const target = cards[Math.min(Math.max(next, 0), cards.length - 1)];
  cards.forEach((c) => (c.tabIndex = c === target ? 0 : -1));
  target.focus();
}

export interface SkillsLibraryAppProps {
  /** Clock for the freshness line; tests pass a fixed one. */
  now?: () => number;
}

export function SkillsLibraryApp({ now = Date.now }: SkillsLibraryAppProps) {
  const [snapshot, setSnapshot] = useState<SkillsSnapshot | null>(null);
  const [details, setDetails] = useState<Record<string, SkillDetail>>({});
  const [queryInput, setQueryInput] = useState("");
  // What is stored; stale values stay here while `filters`/`category` (the
  // effective ones everything else reads) show them as All/Any (spec 162).
  const [storedFilters, setFilters] = useState<SkillFilters>(EMPTY_FILTERS);
  const [storedCategory, setCategory] = useState<string>(ALL_CATEGORIES);
  const [restored, setRestored] = useState(false);
  const hydrated = useRef(false);
  const lastSaved = useRef("");
  const { filters, category } = useMemo(
    () => effectiveFilters(storedFilters, storedCategory, snapshot),
    [storedFilters, storedCategory, snapshot],
  );
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [tab, setTab] = useState<DetailTab>("overview");
  const [versionRef, setVersionRef] = useState("main");
  const [flow, setFlowState] = useState<SkillFlow>(NO_FLOW);
  const [busy, setBusy] = useState<{
    requestId: string;
    item: InstalledSkill;
  } | null>(null);
  const [liveText, setLiveText] = useState("");
  const flowRef = useRef<SkillFlow>(NO_FLOW);
  const busyRef = useRef(busy);
  busyRef.current = busy;
  const returnFocusId = useRef<string | null>(null);

  const setFlow = (next: SkillFlow): void => {
    flowRef.current = next;
    setFlowState(next);
  };

  // ── Host messages ───────────────────────────────────────────────────────
  useEffect(() => {
    const onMessage = (event: MessageEvent): void => {
      const message = event.data as HostMessage | null;
      if (!message || typeof message !== "object") return;
      switch (message.type) {
        case MessageType.SKILLS_SNAPSHOT:
          // The remembered filters apply once, on the first snapshot.
          if (!hydrated.current) {
            const saved = message.savedFilters;
            lastSaved.current = JSON.stringify(saved);
            setFilters({
              ...EMPTY_FILTERS,
              source: saved.source,
              lifecycle: saved.lifecycle,
              risk: saved.risk,
              audience: saved.audience,
              installedOnly: saved.installedOnly,
            });
            setCategory(saved.category);
            setRestored(true);
            hydrated.current = true;
          }
          setSnapshot(message);
          break;
        case MessageType.SKILLS_DETAIL:
          setDetails((d) => ({ ...d, [message.skillId]: message }));
          break;
        case MessageType.SKILLS_PROGRESS: {
          const current = flowRef.current;
          if (
            current.stage === "form" &&
            current.requestId === message.requestId
          ) {
            setFlow({
              ...current,
              progress: { done: message.done, total: message.total },
            });
          }
          break;
        }
        case MessageType.SKILLS_OP_RESULT:
          if (!resolveSourceResult(message)) onResult(message);
          break;
        case MessageType.SKILLS_OPEN_ADD_SOURCE:
          openAddSourceRef.current();
          break;
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
    // onResult reads refs only.
  }, []);

  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent): void => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "f") {
        event.preventDefault();
        document.getElementById(SEARCH_ID)?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // ── Ops ─────────────────────────────────────────────────────────────────
  const sendAdd = (
    skill: CatalogSkill,
    payload: SkillAddPayload,
    replace: boolean,
  ): void => {
    const sent = { ...payload, requestId: nextRequestId(), replace };
    if (replace) {
      const current = flowRef.current;
      const conflicts = current.stage === "replace" ? current.conflicts : [];
      setFlow({
        stage: "replace",
        skill,
        payload: sent,
        conflicts,
        requestId: sent.requestId,
      });
    } else {
      setFlow({
        stage: "form",
        skill,
        kind: payload.target.kind,
        requestId: sent.requestId,
        payload: sent,
        progress: null,
      });
    }
    postTypedMessage(MessageType.SKILLS_ADD, sent);
  };

  const sendUpdate = (item: InstalledSkill): void => {
    const requestId = nextRequestId();
    setBusy({ requestId, item });
    postTypedMessage(MessageType.SKILLS_UPDATE, {
      requestId,
      installedId: item.id,
    });
  };

  const sendRemove = (item: InstalledSkill): void => {
    const requestId = nextRequestId();
    setFlow({ stage: "remove", item, requestId });
    postTypedMessage(MessageType.SKILLS_REMOVE, {
      requestId,
      installedId: item.id,
    });
  };

  function onResult(result: SkillOpResultPayload): void {
    const current = flowRef.current;
    const pendingUpdate = busyRef.current;
    if (pendingUpdate && pendingUpdate.requestId === result.requestId) {
      setBusy(null);
      if (!result.ok) {
        setFlow({
          stage: "error",
          title: `Couldn't update ${pendingUpdate.item.name}`,
          message: result.message,
          retry: { type: "update", item: pendingUpdate.item },
        });
      }
      return;
    }
    if (!("requestId" in current) || current.requestId !== result.requestId)
      return;
    if (result.ok) {
      setFlow(NO_FLOW);
      return;
    }
    if (current.stage === "remove") {
      setFlow({
        stage: "error",
        title: `Couldn't remove ${current.item.name}`,
        message: result.message,
        retry: { type: "remove", item: current.item },
      });
      return;
    }
    if (current.stage !== "form" && current.stage !== "replace") return;
    const payload = current.payload;
    if (!payload) return;
    if (result.conflicts && result.conflicts.length > 0 && !payload.replace) {
      setFlow({
        stage: "replace",
        skill: current.skill,
        payload,
        conflicts: result.conflicts,
        requestId: null,
      });
      return;
    }
    setFlow({
      stage: "error",
      title: `Couldn't add ${current.skill.name}`,
      message: `${result.message} Nothing was written.`,
      retry: { type: "add", skill: current.skill, payload },
    });
  }

  const startAdd = (skill: CatalogSkill, kind: AddTargetKind): void => {
    if (isHighRisk(skill.risk)) setFlow({ stage: "risk", skill, kind });
    else openForm(skill, kind);
  };

  const openForm = (skill: CatalogSkill, kind: AddTargetKind): void =>
    setFlow({
      stage: "form",
      skill,
      kind,
      requestId: null,
      payload: null,
      progress: null,
    });

  const onAddSubmit = (request: AddRequest): void => {
    const current = flowRef.current;
    if (current.stage !== "form") return;
    const payload: SkillAddPayload = {
      requestId: "",
      skillId: current.skill.id,
      ref: request.ref,
      target: request.target,
      replace: false,
    };
    sendAdd(current.skill, payload, false);
  };

  const onRetry = (retry: RetryAction): void => {
    if (retry.type === "add")
      sendAdd(retry.skill, retry.payload, retry.payload.replace);
    else if (retry.type === "update") {
      setFlow(NO_FLOW);
      sendUpdate(retry.item);
    } else sendRemove(retry.item);
  };

  // ── Search debounce and derived lists ───────────────────────────────────
  useEffect(() => {
    const timer = window.setTimeout(
      () =>
        setFilters((f) =>
          f.query === queryInput ? f : { ...f, query: queryInput },
        ),
      SEARCH_DEBOUNCE_MS,
    );
    return () => window.clearTimeout(timer);
  }, [queryInput]);

  const skills = snapshot?.skills ?? [];
  const installed = snapshot?.installed ?? [];
  // Installed is a rail view of its own, so the catalog (and the rail's
  // counts) ignore it.
  const filtered = useMemo(
    () => filterSkills(skills, { ...filters, installedOnly: false }, installed),
    [skills, filters, installed],
  );
  const counts = useMemo(() => categoryCounts(filtered), [filtered]);
  const visible = useMemo(
    () => sortProductionFirst(inCategory(filtered, category)),
    [filtered, category],
  );

  useEffect(() => {
    if (snapshot) setLiveText(skillCountText(visible.length));
  }, [visible.length, filters, snapshot !== null]);

  const selected = skills.find((s) => s.id === selectedId) ?? null;
  const selectedDetail = selected ? (details[selected.id] ?? null) : null;

  useEffect(() => {
    if (selectedId && !details[selectedId]) {
      postTypedMessage(MessageType.SKILLS_DETAIL_REQUEST, {
        skillId: selectedId,
      });
    }
  }, [selectedId]);

  useEffect(() => {
    setVersionRef(versionChoices(selectedDetail)[0].value);
  }, [selectedId, selectedDetail]);

  useEffect(() => {
    if (selectedId === null && returnFocusId.current) {
      const id = returnFocusId.current;
      returnFocusId.current = null;
      Array.from(document.querySelectorAll<HTMLElement>("[data-skill-id]"))
        .find((el) => el.dataset.skillId === id)
        ?.focus();
    }
  }, [selectedId]);

  const openSkill = (skill: CatalogSkill): void => {
    setSelectedId(skill.id);
    setTab("overview");
  };
  const closeDetail = (): void => {
    returnFocusId.current = selectedId;
    setSelectedId(null);
  };

  // Remember the filters and category, not the search query. Saved 300 ms
  // after the last change; skipped when nothing differs from what the host has.
  const { source, lifecycle, risk, audience, installedOnly } = storedFilters;
  useEffect(() => {
    if (!hydrated.current) return;
    const next = {
      schema: 1 as const,
      source,
      lifecycle,
      risk,
      audience,
      installedOnly,
      category: storedCategory,
    };
    const key = JSON.stringify(next);
    if (key === lastSaved.current) return;
    const timer = window.setTimeout(() => {
      lastSaved.current = key;
      postTypedMessage(MessageType.SKILLS_SET_FILTERS, { filters: next });
    }, SAVE_FILTERS_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [source, lifecycle, risk, audience, installedOnly, storedCategory]);

  const setFilter = <K extends keyof SkillFilters>(
    key: K,
    value: SkillFilters[K],
  ): void => {
    setRestored(false);
    setFilters((f) => ({ ...f, [key]: value }));
  };
  const chooseCategory = (value: string): void => {
    setRestored(false);
    setCategory(value);
  };
  const clearFilters = (): void => {
    setRestored(false);
    setQueryInput("");
    setFilters(EMPTY_FILTERS);
    setCategory(ALL_CATEGORIES);
  };

  const refresh = (): void => postTypedMessage(MessageType.SKILLS_REFRESH, {});
  const openAddSource = (): void =>
    openAddSourceDialog({
      sources: snapshot?.sources ?? [],
      hasWorkspace: (snapshot?.workspaceTargets.length ?? 0) > 0,
      onAdded: (sourceId) => {
        if (sourceId) setFilter("source", sourceId);
      },
    });
  const openManageSources = (): void =>
    openManageSourcesDialog(snapshot?.sources ?? []);
  const openAddSourceRef = useRef(openAddSource);
  openAddSourceRef.current = openAddSource;
  const offline = snapshot?.status === "offline";
  const addDisabledReason = offline ? OFFLINE_ADD_REASON : null;

  // ── Render ──────────────────────────────────────────────────────────────
  // Same shell as Settings: header (title, search), tinted rail, page body.
  const signedOut = snapshot?.status === "signed-out";
  const header = (
    <header className="ui-page-header skills-header">
      <div className="skills-header-text">
        <h1 className="ui-page-header-title">Skills Library</h1>
        {snapshot && !signedOut ? (
          <span className="skills-muted">{freshnessText(snapshot, now())}</span>
        ) : null}
      </div>
      {signedOut ? null : (
        <SearchField
          id={SEARCH_ID}
          value={queryInput}
          onChange={setQueryInput}
          placeholder="Search skills"
        />
      )}
      <IconButton
        icon="refresh"
        label="Refresh catalog"
        size="sm"
        disabled={snapshot?.refreshing ?? false}
        disabledReason={snapshot?.refreshing ? "Refreshing…" : undefined}
        onClick={refresh}
      />
      {snapshot ? (
        <Button
          variant="ghost"
          size="sm"
          iconEnd="link-external"
          onClick={() => openUrl(snapshot.hubUrl)}
        >
          Open Best Skills
        </Button>
      ) : null}
    </header>
  );

  if (snapshot && signedOut) {
    return (
      <div className="skills-app">
        {header}
        <div className="skills-state">
          <EmptyState
            icon="account"
            title="Sign in to GitHub to browse skills"
            description="Flow reads the catalog through the GitHub CLI. Run `gh auth login`, then refresh."
          />
          <div className="skills-state-actions">
            <Button
              variant="ghost"
              iconEnd="link-external"
              onClick={() => openUrl(snapshot.hubUrl)}
            >
              Open Best Skills
            </Button>
          </div>
        </div>
      </div>
    );
  }

  const railProps = {
    total: filtered.length,
    installedCount: installed.length,
    counts,
    value: filters.installedOnly ? INSTALLED_VIEW : category,
    onChange: (value: string): void => {
      if (value === INSTALLED_VIEW) {
        setFilter("installedOnly", true);
        return;
      }
      setFilter("installedOnly", false);
      chooseCategory(value);
    },
  };
  const loading =
    !snapshot || (snapshot.status === "loading" && skills.length === 0);
  const tabbableId = visible.some((s) => s.id === selectedId)
    ? selectedId
    : visible[0]?.id;
  const categoryTitle = category === ALL_CATEGORIES ? "All skills" : category;

  let main;
  if (filters.installedOnly) {
    main = (
      <InstalledView
        installed={installed}
        skills={skills}
        query={filters.query}
        busyId={busy?.item.id ?? null}
        updateDisabledReason={addDisabledReason}
        onUpdate={sendUpdate}
        onRemove={(item) => setFlow({ stage: "remove", item, requestId: null })}
      />
    );
  } else if (loading) {
    main = (
      <div
        className="skills-grid"
        aria-busy="true"
        aria-label="Loading catalog…"
      >
        <p className="skills-muted">Loading catalog…</p>
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <div
            key={i}
            className="skills-card skills-skeleton"
            aria-hidden="true"
          />
        ))}
      </div>
    );
  } else if (snapshot.status === "error" && skills.length === 0) {
    main = (
      <InlineError
        message={snapshot.message ?? "Couldn't load the skills catalog."}
        onRetry={refresh}
      />
    );
  } else if (visible.length === 0) {
    main = (
      <EmptyState
        icon="search"
        title={
          filters.query.trim()
            ? `No skills match "${filters.query.trim()}"`
            : "No skills match these filters"
        }
        description="Try fewer words, or clear the filters."
        action={
          hasActiveFilters(filters, category)
            ? { label: "Clear filters", onClick: clearFilters }
            : undefined
        }
      />
    );
  } else {
    main = (
      <div
        className="skills-grid"
        role="grid"
        aria-label={`${categoryTitle} skills`}
      >
        <div role="row" className="skills-grid-row">
          {visible.map((skill) => (
            <SkillCard
              key={skill.id}
              skill={skill}
              facts={badgeFacts(skill, snapshot)}
              selected={skill.id === selectedId}
              tabbable={skill.id === tabbableId}
              onOpen={openSkill}
              onKeyDown={moveInGrid}
            />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="skills-app">
      {header}
      <div className={selected ? "skills-body has-detail" : "skills-body"}>
        <CategoryRail {...railProps} />
        <main className="ui-setting-page skills-main">
          <SkillBanners
            snapshot={snapshot}
            offline={offline}
            onRefresh={refresh}
            onOpenUrl={openUrl}
          />
          <header className="ui-page-intro">
            <h2 className="ui-page-intro-title">
              {filters.installedOnly ? "Installed" : categoryTitle}
            </h2>
            <p className="ui-page-intro-description">
              {filters.installedOnly
                ? installedSummaryText(installed)
                : `${skillCountText(visible.length)} · Production first${
                    restored && hasActiveFilters(filters, category)
                      ? " · filters from last time"
                      : ""
                  }`}
            </p>
          </header>
          <SkillFilterRow
            filters={filters}
            category={category}
            onFilter={setFilter}
            onClear={clearFilters}
            snapshot={snapshot}
            skills={skills}
            railProps={railProps}
            onAddSource={openAddSource}
            onManageSources={openManageSources}
          />
          {main}
        </main>
        {selected && snapshot ? (
          <SkillDetailPane
            skill={selected}
            detail={selectedDetail}
            facts={badgeFacts(selected, snapshot)}
            copies={installedFor(selected, installed)}
            tab={tab}
            onTabChange={setTab}
            versionRef={versionRef}
            onVersionChange={setVersionRef}
            addDisabledReason={addDisabledReason}
            busyId={busy?.item.id ?? null}
            onClose={closeDetail}
            onAdd={(kind) => startAdd(selected, kind)}
            onUpdate={sendUpdate}
            onRemove={(item) =>
              setFlow({ stage: "remove", item, requestId: null })
            }
            onOpenUrl={openUrl}
          />
        ) : null}
      </div>
      <div className="skills-sr-only" role="status" aria-live="polite">
        {liveText}
      </div>
      <SkillFlowDialogs
        flow={flow}
        detail={flow.stage === "form" ? (details[flow.skill.id] ?? null) : null}
        versionRef={versionRef}
        customSource={
          snapshot && flow.stage === "form"
            ? badgeFacts(flow.skill, snapshot).customSource
            : null
        }
        workspaceTargets={snapshot?.workspaceTargets ?? []}
        globalTargets={snapshot?.globalTargets ?? []}
        onClose={() => setFlow(NO_FLOW)}
        onRiskConfirmed={() => {
          if (flow.stage === "risk") openForm(flow.skill, flow.kind);
        }}
        onViewFiles={() => {
          if (flow.stage === "risk") {
            setSelectedId(flow.skill.id);
            setTab("files");
          }
          setFlow(NO_FLOW);
        }}
        onAddSubmit={onAddSubmit}
        onReplaceConfirmed={() => {
          if (flow.stage === "replace") sendAdd(flow.skill, flow.payload, true);
        }}
        onRemoveConfirmed={() => {
          if (flow.stage === "remove") sendRemove(flow.item);
        }}
        onRetry={onRetry}
        onShowOutput={() =>
          postTypedMessage(MessageType.SKILLS_SHOW_OUTPUT, {})
        }
      />
    </div>
  );
}

/**
 * LeftPanel.tsx — the one scrolling column of Flow Home (Spec 246) shaped into
 * the stewardship cockpit slice 1 (Spec 267): header, share, tier-1 Inbox,
 * status Pipeline, filtered Docs mini sheet, Continue and This note. State
 * comes whole from the host snapshot; clicks post action ids.
 */

import { useEffect, useRef, useState } from "react";
import { Button } from "../components/Button";
import { IconButton } from "../components/IconButton";
import { Menu, MenuButton } from "../components/Menu";
import {
  HOME_ATTENTION_LIMIT,
  HOME_COMPACT_LIMIT,
  type HomeDocRow,
  type HomeLeftPanel,
  type HomePipelineModel,
  type HomeShareModel,
  type HomeStatusResult,
} from "../../shared/payloads/homePayloads";
import {
  filterPipelineDocs,
  pipelineEmptyText,
  statusTone,
} from "../../shared/statusPipeline";
import { runAction, setNoteStatus, undoNoteStatus } from "./homeActions";
import { HomeSection, ToneDot } from "./HomeSection";
import { NoteRefList } from "./NoteLists";
import { ShareCard } from "./ShareCard";

function scrollToSection(section: string): void {
  const el = document.getElementById(`section-${section}`);
  if (!el) return;
  if (el instanceof HTMLDetailsElement) el.open = true;
  el.scrollIntoView?.({ block: "start" });
}

function StateLine({ state }: { state: NonNullable<HomeLeftPanel["state"]> }) {
  return (
    <div className="home-state" data-kind={state.kind} role="status">
      <span className="home-state-text">{state.text}</span>
      {state.actionId && state.actionLabel ? (
        <Button
          variant="secondary"
          size="sm"
          onClick={() => runAction(state.actionId ?? "")}
        >
          {state.actionLabel}
        </Button>
      ) : null}
    </div>
  );
}

function Inbox({ left }: { left: HomeLeftPanel }) {
  const [all, setAll] = useState(false);
  if (left.inbox.length === 0) return null;
  const shown = all ? left.inbox : left.inbox.slice(0, HOME_ATTENTION_LIMIT);
  return (
    <HomeSection id="section-inbox" title="Inbox">
      <ul className="home-list">
        {shown.map((item) => (
          <li key={item.id} className="home-attention-item">
            <span className="home-attention-text">{item.problem}</span>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => runAction(item.actionId)}
            >
              {item.actionLabel}
            </Button>
          </li>
        ))}
      </ul>
      {left.inboxTotal > HOME_ATTENTION_LIMIT && !all ? (
        <Button variant="ghost" size="sm" onClick={() => setAll(true)}>
          {`View all ${left.inboxTotal}`}
        </Button>
      ) : null}
    </HomeSection>
  );
}

function PipelineFilters({
  pipeline,
  filter,
  onFilter,
}: {
  pipeline: HomePipelineModel;
  filter: string;
  onFilter: (value: string) => void;
}) {
  if (pipeline.emptyKind) {
    return (
      <p className="home-muted home-pipeline-empty">
        {pipelineEmptyText(pipeline.emptyKind)}
      </p>
    );
  }
  return (
    <div
      className="home-pipeline-filters"
      role="group"
      aria-label="Filter docs by status"
    >
      <button
        type="button"
        className="home-filter-chip"
        aria-pressed={filter === "all"}
        onClick={() => onFilter("all")}
      >
        <span>All</span>
        <span className="home-filter-count">{pipeline.totalDocs}</span>
      </button>
      {pipeline.statuses.map((status) => (
        <button
          key={status.value}
          type="button"
          className="home-filter-chip"
          aria-pressed={filter.toLowerCase() === status.value.toLowerCase()}
          onClick={() => onFilter(status.value)}
        >
          <span
            className="home-status-dot"
            data-tone={status.tone}
            aria-hidden="true"
          />
          <span>{status.value}</span>
          <span className="home-filter-count">{status.count}</span>
        </button>
      ))}
      {pipeline.missingCount > 0 ? (
        <button
          type="button"
          className="home-filter-chip"
          aria-pressed={filter === "__missing__"}
          onClick={() => onFilter("__missing__")}
        >
          <span>No status</span>
          <span className="home-filter-count">{pipeline.missingCount}</span>
        </button>
      ) : null}
    </div>
  );
}

function Pipeline({
  pipeline,
  filter,
  onFilter,
}: {
  pipeline: HomePipelineModel;
  filter: string;
  onFilter: (value: string) => void;
}) {
  return (
    <HomeSection id="section-pipeline" title="Pipeline">
      <PipelineFilters
        pipeline={pipeline}
        filter={filter}
        onFilter={onFilter}
      />
    </HomeSection>
  );
}

function StatusPill({
  workspacePath,
  doc,
  options,
}: {
  workspacePath: string;
  doc: HomeDocRow;
  options: string[];
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  useEffect(() => {
    if (wasOpen.current && !open) ref.current?.focus();
    wasOpen.current = open;
  }, [open]);
  const label =
    doc.status ?? (doc.hasFrontmatter ? "No status" : "No frontmatter");
  return (
    <>
      <button
        ref={ref}
        type="button"
        className="home-status-pill"
        data-tone={doc.status ? statusTone(doc.status) : "neutral"}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Status for ${doc.title}: ${label}`}
        onClick={() => setOpen((value) => !value)}
      >
        {label}
      </button>
      <Menu
        open={open}
        label={`Change status for ${doc.title}`}
        anchorRef={ref}
        placement="bottom-start"
        items={options.map((option) => ({
          type: "item" as const,
          label: option,
          onSelect: () => {
            setOpen(false);
            setNoteStatus(workspacePath, doc.path, option, doc.mtimeMs);
          },
        }))}
        onClose={() => setOpen(false)}
      />
    </>
  );
}

function Docs({
  left,
  filter,
  statusResult,
}: {
  left: HomeLeftPanel;
  filter: string;
  statusResult: HomeStatusResult | null;
}) {
  const docs = filterPipelineDocs(left.pipeline.docs, filter);
  return (
    <HomeSection
      id="section-docs"
      title="Docs"
      trailing={
        <Button
          variant="ghost"
          size="sm"
          iconEnd="link-external"
          onClick={() => runAction(left.pipeline.openSheetActionId)}
        >
          Open full sheet
        </Button>
      }
    >
      {statusResult ? (
        <div
          className="home-status-notice"
          data-kind={statusResult.kind}
          role="status"
        >
          <span className="home-status-notice-text">
            {statusResult.message}
          </span>
          {statusResult.canUndo ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => undoNoteStatus(left.pipeline.workspacePath)}
            >
              Undo
            </Button>
          ) : null}
        </div>
      ) : null}
      {docs.length === 0 ? (
        <p className="home-muted">No docs match this status.</p>
      ) : (
        <table className="home-docs-table" aria-label="Docs">
          <thead>
            <tr>
              <th scope="col">Title</th>
              <th scope="col">Status</th>
              <th scope="col" className="home-docs-owner">
                Owner
              </th>
            </tr>
          </thead>
          <tbody>
            {docs.map((doc) => (
              <tr key={doc.path}>
                <td className="home-docs-title">
                  <button
                    type="button"
                    className="home-li home-doc-link"
                    title={doc.path}
                    onClick={() => runAction(doc.openActionId)}
                  >
                    <span className="home-li-title">{doc.title}</span>
                  </button>
                </td>
                <td className="home-docs-status">
                  <StatusPill
                    workspacePath={left.pipeline.workspacePath}
                    doc={doc}
                    options={left.pipeline.statusOptions}
                  />
                </td>
                <td className="home-docs-owner">{doc.owner ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </HomeSection>
  );
}

function ThisNote({ left }: { left: HomeLeftPanel }) {
  const note = left.thisNote;
  if (!note) return null;
  return (
    <HomeSection id="section-note" title="This note">
      <p className="home-this-title">{note.title}</p>
      <div className="home-this-group">
        <h4 className="home-sub-label">{`Linked from ${note.linkedFrom.length}`}</h4>
        <NoteRefList notes={note.linkedFrom} limit={HOME_COMPACT_LIMIT} />
      </div>
      <div className="home-this-group">
        <h4 className="home-sub-label">{`Links to ${note.linksTo.length}`}</h4>
        <NoteRefList
          notes={note.linksTo}
          limit={HOME_COMPACT_LIMIT}
          empty="No outgoing links"
        />
      </div>
      <div className="home-actions-row">
        {note.showInGraphActionId ? (
          <Button
            variant="ghost"
            size="sm"
            iconStart="target"
            onClick={() => runAction(note.showInGraphActionId ?? "")}
          >
            Show in graph
          </Button>
        ) : (
          <span />
        )}
        <Button
          variant="ghost"
          size="sm"
          iconEnd="link-external"
          onClick={() => runAction(note.openGraphActionId)}
        >
          Open full graph
        </Button>
      </div>
    </HomeSection>
  );
}

export function LeftPanel({
  left,
  share,
  focus,
  statusResult = null,
}: {
  left: HomeLeftPanel;
  share: HomeShareModel | null;
  focus?: { section: string; seq: number } | null;
  statusResult?: HomeStatusResult | null;
}) {
  const [filter, setFilter] = useState("all");
  useEffect(() => {
    if (filter === "all" || filter === "__missing__") return;
    if (
      !left.pipeline.statuses.some(
        (s) => s.value.toLowerCase() === filter.toLowerCase(),
      )
    ) {
      setFilter("all");
    }
  }, [filter, left.pipeline.statuses]);

  useEffect(() => {
    if (focus) scrollToSection(focus.section);
  }, [focus]);

  useEffect(() => {
    const initial = window.FLOW_HOME_INIT?.section;
    // "share" is the top of the column; only explicit deeper focus scrolls.
    if (initial && initial !== "share") scrollToSection(initial);
  }, []);

  return (
    <div id="section-focus" className="home-left">
      <header className="home-header">
        <span className="home-brand">Flow</span>
        <div className="home-header-actions">
          <IconButton
            icon="add"
            label="New note"
            size="sm"
            onClick={() => runAction(left.header.newNoteActionId)}
          />
          <MenuButton
            label="More actions"
            items={left.header.overflow.map((a) => ({
              type: "item" as const,
              label: a.label,
              onSelect: () => runAction(a.actionId),
            }))}
          />
        </div>
      </header>

      {share ? (
        <button
          type="button"
          className="home-share-strip"
          data-kind={share.kind}
          data-tone={share.tone}
          onClick={() => scrollToSection("share")}
        >
          <ToneDot tone={share.tone} />
          <span className="home-share-strip-text">{share.statusText}</span>
        </button>
      ) : null}

      <div className="home-scroll">
        {left.state ? <StateLine state={left.state} /> : null}

        {share ? (
          <div id="section-share">
            <ShareCard share={share} />
          </div>
        ) : null}

        <Inbox left={left} />
        <Pipeline
          pipeline={left.pipeline}
          filter={filter}
          onFilter={setFilter}
        />
        <Docs left={left} filter={filter} statusResult={statusResult} />

        {left.recent.length > 0 ? (
          <HomeSection id="section-continue" title="Continue">
            <NoteRefList notes={left.recent} limit={HOME_COMPACT_LIMIT} />
          </HomeSection>
        ) : null}

        <ThisNote left={left} />
      </div>
    </div>
  );
}

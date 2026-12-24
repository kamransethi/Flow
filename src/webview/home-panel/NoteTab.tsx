/**
 * NoteTab.tsx — everything about the open note: card, mini graph, link
 * lists, problems, placeholders and writing toggles. All state comes from
 * the snapshot; every click posts an action id.
 */

import { useState } from "react";
import { Badge } from "../components/Badge";
import { Button } from "../components/Button";
import { EmptyState } from "../components/EmptyState";
import { Icon } from "../components/Icon";
import type {
  HomeNoteModel,
  HomeNoteRef,
  HomeProblem,
  HomeRow,
} from "../../shared/payloads/homePayloads";
import { runAction } from "./homeActions";
import { MiniGraph } from "./MiniGraph";
import { NoteLists, NoteRefList } from "./NoteLists";

function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

function NoteCard({ note }: { note: HomeNoteModel }) {
  const words = note.words ?? 0;
  const selected = note.selectedWords ?? 0;
  const count =
    selected > 0
      ? `${selected.toLocaleString("en-US")} selected of ${words.toLocaleString("en-US")}`
      : `${words.toLocaleString("en-US")} words`;
  return (
    <>
      <div className="home-note-head">
        <span className="home-note-title">{note.title}</span>
        {note.folder ? (
          <span className="home-note-folder">{note.folder}</span>
        ) : null}
      </div>
      <div className="home-meta">
        {(note.tags ?? []).map((tag) => (
          <Badge key={tag} variant="accent" size="sm">
            {`#${tag}`}
          </Badge>
        ))}
        <span>{count}</span>
        {note.readingTime ? <span>{`${note.readingTime} min`}</span> : null}
        {note.statsActionId ? (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => runAction(note.statsActionId ?? "")}
          >
            Stats
          </Button>
        ) : null}
      </div>
    </>
  );
}

function GraphSection({ note }: { note: HomeNoteModel }) {
  const graph = note.graph;
  if (note.ignored) {
    return (
      <p className="home-muted">
        This note is ignored by the link index, so it has no graph.
      </p>
    );
  }
  if (!graph || graph.kind === "off") {
    return (
      <p className="home-muted">
        Link index is off. Turn it on in Setup to see this note&apos;s
        neighbourhood.
      </p>
    );
  }
  if (graph.kind === "indexing") {
    return <p className="home-muted">Indexing links…</p>;
  }
  return (
    <>
      <MiniGraph
        centre={graph.centre}
        neighbours={graph.neighbours}
        title={note.title ?? "this note"}
      />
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
    </>
  );
}

function Problem({ problem }: { problem: HomeProblem }) {
  return (
    <li className="home-problem">
      <button
        type="button"
        className="home-li"
        title={problem.description}
        onClick={() => runAction(problem.openActionId)}
      >
        <code className="home-li-title">{problem.target}</code>
        <span className="home-li-meta">{`line ${problem.line}`}</span>
      </button>
      <Button
        variant="ghost"
        size="sm"
        aria-label={`Fix ${problem.target}`}
        onClick={() => runAction(problem.fixActionId)}
      >
        Fix
      </Button>
    </li>
  );
}

function Problems({ note }: { note: HomeNoteModel }) {
  const broken = note.problems.filter((p) => p.kind === "broken");
  const ambiguous = note.problems.filter((p) => p.kind === "ambiguous");
  if (note.problems.length === 0) return null;
  return (
    <div
      className="home-callout home-callout-danger"
      role="group"
      aria-label="Link problems"
    >
      <div className="home-callout-head">
        <Icon name="warning" size={14} />
        <b>
          {[
            broken.length ? plural(broken.length, "broken link") : "",
            ambiguous.length ? plural(ambiguous.length, "ambiguous link") : "",
          ]
            .filter(Boolean)
            .join(", ")}
        </b>
        {note.repairAllActionId ? (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => runAction(note.repairAllActionId ?? "")}
          >
            Repair all
          </Button>
        ) : null}
      </div>
      <ul className="home-list">
        {note.problems.map((p) => (
          <Problem key={p.key} problem={p} />
        ))}
      </ul>
    </div>
  );
}

function Placeholders({ note }: { note: HomeNoteModel }) {
  const [open, setOpen] = useState(false);
  if (note.placeholders.length === 0) return null;
  return (
    <div className="home-callout home-callout-muted">
      <button
        type="button"
        className="home-callout-toggle"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <Icon name={open ? "chevron-down" : "chevron-right"} size={14} />
        {`${plural(note.placeholders.length, "placeholder")} · ignored`}
      </button>
      {open ? (
        <ul className="home-list">
          {note.placeholders.map((p) => (
            <li key={`${p.target}:${p.line}`} className="home-li-static">
              <code>{p.target}</code>
              <span className="home-li-meta">{`line ${p.line}`}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function Toggle({ row }: { row: HomeRow }) {
  const state = row.description ?? "";
  const on = row.tone === "ok";
  return (
    <button
      type="button"
      className="home-tog"
      data-on={on ? "true" : undefined}
      title={row.tooltip}
      aria-label={`${row.label} ${state}`.trim()}
      disabled={!row.actionId}
      onClick={() => runAction(row.actionId ?? "")}
    >
      <span>{row.label}</span>
      <span className="home-tog-state">{state}</span>
    </button>
  );
}

export interface NoteTabProps {
  note: HomeNoteModel;
  recent: HomeNoteRef[];
}

export function NoteTab({ note, recent }: NoteTabProps) {
  if (note.kind === "noFolder") {
    return (
      <EmptyState
        icon="folder-opened"
        title="Open a folder"
        description="Flow reads the notes in your workspace folder. Open one to see links and problems."
      />
    );
  }
  if (note.kind === "outside") {
    return (
      <EmptyState
        icon="file"
        title="Note is outside the workspace"
        description="This file is outside the open folder, so Flow has no links for it."
      />
    );
  }
  if (note.kind === "none") {
    return (
      <>
        <EmptyState
          icon="markdown"
          title="No note open"
          description="Open a Markdown note to see its links, problems and tools."
        />
        {recent.length > 0 ? (
          <section className="home-section" aria-label="Recent notes">
            <h3 className="home-label">Recent</h3>
            <NoteRefList notes={recent} />
          </section>
        ) : null}
      </>
    );
  }
  return (
    <div className="home-stack">
      <div className="home-card">
        <NoteCard note={note} />
        <GraphSection note={note} />
        <NoteLists note={note} />
        <div className="home-togs" role="group" aria-label="Writing tools">
          <Toggle row={note.toggles.spell} />
          <Toggle row={note.toggles.dictionary} />
          <Toggle row={note.toggles.markdown} />
        </div>
      </div>
      <Problems note={note} />
      <Placeholders note={note} />
    </div>
  );
}

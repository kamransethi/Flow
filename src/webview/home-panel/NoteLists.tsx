/**
 * NoteLists.tsx — Linked from / Links to / Related for the open note, behind
 * one segmented switch. Lists show 8 rows, then "Show all N".
 */

import { useState, type ReactNode } from "react";
import { Button } from "../components/Button";
import { SegmentedControl } from "../components/SegmentedControl";
import type {
  HomeNoteModel,
  HomeNoteRef,
} from "../../shared/payloads/homePayloads";
import { linkRelated, runAction } from "./homeActions";

export const LIST_LIMIT = 8;
type ListKind = "from" | "to" | "related";

interface RowProps {
  note: HomeNoteRef;
  meta?: string;
  broken?: boolean;
  trailing?: ReactNode;
}

function NoteRow({ note, meta, broken, trailing }: RowProps) {
  return (
    <li className="home-li-item">
      <button
        type="button"
        className="home-li"
        title={note.path}
        onClick={() => runAction(note.actionId)}
      >
        <span
          className={broken ? "home-li-dot home-li-dot-broken" : "home-li-dot"}
          aria-hidden="true"
        />
        <span className="home-li-title">{note.title}</span>
        {meta ? <span className="home-li-meta">{meta}</span> : null}
      </button>
      {trailing}
    </li>
  );
}

export function NoteRefList({
  notes,
  empty = "None",
}: {
  notes: HomeNoteRef[];
  empty?: string;
}) {
  const [all, setAll] = useState(false);
  if (notes.length === 0) return <p className="home-muted">{empty}</p>;
  const shown = all ? notes : notes.slice(0, LIST_LIMIT);
  return (
    <>
      <ul className="home-list">
        {shown.map((n) => (
          <NoteRow key={n.workspacePath + n.path} note={n} />
        ))}
      </ul>
      {notes.length > LIST_LIMIT && !all ? (
        <Button variant="ghost" size="sm" onClick={() => setAll(true)}>
          {`Show all ${notes.length}`}
        </Button>
      ) : null}
    </>
  );
}

export function NoteLists({ note }: { note: HomeNoteModel }) {
  const [kind, setKind] = useState<ListKind>("from");
  const [all, setAll] = useState(false);
  const options = [
    { value: "from", label: `Linked from ${note.linkedFrom.length}` },
    { value: "to", label: `Links to ${note.linksTo.length}` },
    { value: "related", label: `Related ${note.related.length}` },
  ];

  const choose = (value: string) => {
    setKind(value as ListKind);
    setAll(false);
  };

  const total =
    kind === "from"
      ? note.linkedFrom.length
      : kind === "to"
        ? note.linksTo.length
        : note.related.length;
  const limit = all ? total : LIST_LIMIT;

  return (
    <div className="home-lists">
      <SegmentedControl
        label="Note connections"
        size="sm"
        options={options}
        value={kind}
        onChange={choose}
        className="home-seg"
      />
      {total === 0 ? (
        <p className="home-muted">
          {kind === "related" ? "No related notes yet" : "None"}
        </p>
      ) : (
        <ul className="home-list">
          {kind === "from"
            ? note.linkedFrom
                .slice(0, limit)
                .map((n) => <NoteRow key={n.path} note={n} />)
            : null}
          {kind === "to"
            ? note.linksTo
                .slice(0, limit)
                .map((n) => (
                  <NoteRow
                    key={n.path}
                    note={n}
                    broken={n.broken}
                    meta={n.broken ? "broken" : undefined}
                  />
                ))
            : null}
          {kind === "related"
            ? note.related.slice(0, limit).map((n) => (
                <NoteRow
                  key={n.path}
                  note={n}
                  trailing={
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`Link ${n.title}`}
                      onClick={() => linkRelated(n.workspacePath, n.path)}
                    >
                      Link
                    </Button>
                  }
                />
              ))
            : null}
        </ul>
      )}
      {total > LIST_LIMIT && !all ? (
        <Button variant="ghost" size="sm" onClick={() => setAll(true)}>
          {`Show all ${total}`}
        </Button>
      ) : null}
    </div>
  );
}

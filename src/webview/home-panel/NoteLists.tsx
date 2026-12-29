/**
 * NoteLists.tsx — compact note list for Continue and This note (spec 242).
 * Shows `limit` rows, then "Show all N".
 */

import { useState } from "react";
import { Button } from "../components/Button";
import type { HomeNoteRef } from "../../shared/payloads/homePayloads";
import { runAction } from "./homeActions";

export const LIST_LIMIT = 8;
export const COMPACT_LIMIT = 5;

export function NoteRefList({
  notes,
  empty = "None",
  limit = LIST_LIMIT,
}: {
  notes: HomeNoteRef[];
  empty?: string;
  limit?: number;
}) {
  const [all, setAll] = useState(false);
  if (notes.length === 0) return <p className="home-muted">{empty}</p>;
  const shown = all ? notes : notes.slice(0, limit);
  return (
    <>
      <ul className="home-list">
        {shown.map((n) => (
          <li key={n.workspacePath + n.path} className="home-li-item">
            <button
              type="button"
              className="home-li"
              title={n.path}
              onClick={() => runAction(n.actionId)}
            >
              <span className="home-li-dot" aria-hidden="true" />
              <span className="home-li-title">{n.title}</span>
            </button>
          </li>
        ))}
      </ul>
      {notes.length > limit && !all ? (
        <Button variant="ghost" size="sm" onClick={() => setAll(true)}>
          {`Show all ${notes.length}`}
        </Button>
      ) : null}
    </>
  );
}

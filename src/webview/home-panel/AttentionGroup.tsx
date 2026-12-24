/**
 * AttentionGroup.tsx — one "Needs attention" group of the Workspace tab:
 * broken, ambiguous, orphan or placeholder. Broken and ambiguous rows keep
 * the host's order (highest impact first).
 */

import { useState, type CSSProperties } from "react";
import { Button } from "../components/Button";
import type {
  HomeAttentionGroup,
  HomeNoteRef,
  HomeProblem,
} from "../../shared/payloads/homePayloads";
import { fixAll, runAction } from "./homeActions";
import { LIST_LIMIT, NoteRefList } from "./NoteLists";

type ProblemItem = HomeProblem & { file: string; impact: number };

const TITLES: Record<HomeAttentionGroup["kind"], [string, string]> = {
  broken: ["broken link", "broken links"],
  ambiguous: ["ambiguous link", "ambiguous links"],
  orphan: ["orphan note", "orphan notes"],
  placeholder: ["placeholder · ignored", "placeholders · ignored"],
};

function isProblems(
  group: HomeAttentionGroup,
): group is HomeAttentionGroup & { items: ProblemItem[] } {
  return group.kind === "broken" || group.kind === "ambiguous";
}

function ProblemRows({ items, verb }: { items: ProblemItem[]; verb: string }) {
  const [all, setAll] = useState(false);
  const shown = all ? items : items.slice(0, LIST_LIMIT);
  return (
    <>
      <ul className="home-list home-group-items">
        {shown.map((p) => (
          <li key={p.key} className="home-li-item">
            <button
              type="button"
              className="home-li"
              title={p.description}
              onClick={() => runAction(p.openActionId)}
            >
              <span className="home-li-title">{p.file}</span>
              <span className="home-li-meta">{`line ${p.line}`}</span>
            </button>
            <Button
              variant="secondary"
              size="sm"
              aria-label={`${verb} ${p.target} in ${p.file}`}
              onClick={() => runAction(p.fixActionId)}
            >
              {verb}
            </Button>
          </li>
        ))}
      </ul>
      {items.length > LIST_LIMIT && !all ? (
        <Button variant="ghost" size="sm" onClick={() => setAll(true)}>
          {`Show all ${items.length}`}
        </Button>
      ) : null}
    </>
  );
}

export function AttentionGroup({ group }: { group: HomeAttentionGroup }) {
  const [open, setOpen] = useState(false);
  const dim = group.kind === "placeholder";
  const [one, many] = TITLES[group.kind];
  const label = `${group.count} ${group.count === 1 ? one : many}`;
  const toggleText = open ? "Hide" : dim ? "Show" : "Review";
  const pct = dim ? 0 : Math.min(100, group.count * 10);
  const fixable =
    (group.kind === "broken" || group.kind === "ambiguous") &&
    group.fixAllable > 0
      ? group.kind
      : null;
  return (
    <div className="home-group" data-kind={group.kind} data-dim={dim}>
      <div className="home-group-head">
        <span
          className="home-impact"
          style={{ "--home-impact": `${pct}%` } as CSSProperties}
          aria-hidden="true"
        />
        <span className="home-group-label">{label}</span>
        {fixable ? (
          <Button
            variant="secondary"
            size="sm"
            aria-label={`Fix all ${group.fixAllable} ${fixable} links`}
            onClick={() => fixAll(fixable)}
          >
            Fix all
          </Button>
        ) : null}
        {!isProblems(group) ? (
          <Button
            variant="ghost"
            size="sm"
            aria-expanded={open}
            aria-label={`${toggleText} ${label}`}
            onClick={() => setOpen(!open)}
          >
            {toggleText}
          </Button>
        ) : null}
      </div>
      {isProblems(group) ? (
        <ProblemRows
          items={group.items}
          verb={group.kind === "ambiguous" ? "Choose" : "Fix"}
        />
      ) : open ? (
        <NoteRefList notes={group.items as HomeNoteRef[]} />
      ) : null}
    </div>
  );
}

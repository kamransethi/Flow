/**
 * Broken links section of the Issues tab (Inspector).
 *
 * Shows the link problems of THIS note, by the shared definition
 * (core/graph/linkHealth.ts): missing files, missing
 * headings, wikilinks to no note — plus ambiguous wikilinks as warnings.
 * The host's LinkHealthStore sends them as LINK_HEALTH_DOCUMENT_REPORT
 * (features/flow/linkGuardian/linkHealthDocumentFeed.ts) after every
 * refresh and when the editor is ready; selecting a row moves the cursor to
 * the link. The workspace-wide list lives in the Link health view; the
 * empty state opens it through RUN_HOST_COMMAND.
 */

import { onHostMessage } from "../core/hostMessageRouter";
import { MessageType } from "../../shared/messageTypes";
import { registerIssuesSection } from "../core/issuesSections";
import { scrollToBlock } from "../core/editorUtils";
import { runHostCommand } from "../core/hostCommands";
import { createBadge } from "../core/uiDomButtons";
import { createEmptyState } from "../core/uiDomFields";
import { createList, createListRow } from "../core/uiDomList";
import type {
  AmbiguousLinkEntry,
  BrokenLinkEntry,
  LinkHealthDocumentReportPayload,
} from "../../shared/payloads/linkHealthPayloads";
import { findReportedLinkPosition } from "../utils/findReportedLink";
import { REASON_LABELS } from "../utils/linkHealthLabels";

export type BrokenLinksReport = LinkHealthDocumentReportPayload;

type JumpHandler = (sourcePath: string, lineNumber: number) => void;

let report: BrokenLinksReport | null = null;
let jumpToSource: JumpHandler = () => undefined;
const listeners = new Set<() => void>();

/** Stores the latest report and tells mounted sections to redraw. */
export function setBrokenLinksReport(
  next: BrokenLinksReport,
  onJump: JumpHandler,
): void {
  report = next;
  jumpToSource = onJump;
  for (const listener of listeners) listener();
}

/** Groups entries by sourcePath, preserving each group's first-seen order and line order within it. */
function groupBySourceFile(
  entries: BrokenLinkEntry[],
): Map<string, BrokenLinkEntry[]> {
  const groups = new Map<string, BrokenLinkEntry[]>();
  for (const entry of entries) {
    const group = groups.get(entry.sourcePath);
    if (group) {
      group.push(entry);
    } else {
      groups.set(entry.sourcePath, [entry]);
    }
  }
  for (const group of groups.values()) {
    group.sort((a, b) => a.lineNumber - b.lineNumber);
  }
  return groups;
}

function renderBrokenGroups(
  entries: BrokenLinkEntry[],
  onJump: JumpHandler,
): HTMLElement {
  const groups = groupBySourceFile(entries);
  const wrap = document.createElement("div");
  wrap.className = "ui-issues-groups";
  for (const [sourcePath, groupEntries] of groups) {
    const details = document.createElement("details");
    details.className = "ui-issues-group";
    details.open = groups.size === 1;

    const summary = document.createElement("summary");
    summary.className = "ui-issues-group-summary";
    const file = document.createElement("span");
    file.className = "ui-issues-group-file";
    file.textContent = sourcePath;
    file.title = sourcePath;
    summary.append(file, createBadge(String(groupEntries.length)));
    details.appendChild(summary);

    const list = createList(`Broken links in ${sourcePath}`);
    for (const entry of groupEntries) {
      list.appendChild(
        createListRow({
          primary: entry.rawTarget,
          secondary: entry.reason ? REASON_LABELS[entry.reason] : undefined,
          meta: `L${entry.lineNumber}`,
          icon: "error",
          tone: "danger",
          title: `${entry.sourcePath}:${entry.lineNumber}`,
          onSelect: () => onJump(entry.sourcePath, entry.lineNumber),
        }),
      );
    }
    details.appendChild(list);
    wrap.appendChild(details);
  }
  return wrap;
}

/** Warnings: wikilinks whose name matches several notes. */
function renderAmbiguous(
  entries: AmbiguousLinkEntry[],
  onJump: JumpHandler,
): HTMLElement {
  const section = document.createElement("div");
  section.className = "ui-issues-ambiguous";
  const heading = document.createElement("p");
  heading.className = "ui-issues-note";
  heading.append(
    createBadge("Warning", { variant: "warning", size: "sm" }),
    ` ${entries.length} wikilink${entries.length === 1 ? " matches" : "s match"} several notes and open${entries.length === 1 ? "s" : ""} the nearest. Add a folder path ([[folder/name]]) to make ${entries.length === 1 ? "it" : "them"} explicit.`,
  );
  section.appendChild(heading);
  const list = createList("Ambiguous wikilinks");
  for (const entry of entries) {
    list.appendChild(
      createListRow({
        primary: `[[${entry.rawTarget}]]`,
        secondary: entry.candidates.join(", "),
        meta: `L${entry.lineNumber}`,
        icon: "warning",
        tone: "warning",
        title: `${entry.sourcePath}:${entry.lineNumber}`,
        onSelect: () => onJump(entry.sourcePath, entry.lineNumber),
      }),
    );
  }
  section.appendChild(list);
  return section;
}

/**
 * Draws a report into `container` and returns how many findings it shows,
 * or null when no report has arrived yet.
 */
export function renderBrokenLinks(
  container: HTMLElement,
  data: BrokenLinksReport | null,
  onJump: JumpHandler,
): number | null {
  container.replaceChildren();
  if (!data) {
    container.appendChild(
      createEmptyState({
        icon: "search",
        title: "Links not checked yet",
        description:
          "Broken links in this note appear once the link index is ready.",
      }),
    );
    return null;
  }
  if (data.ignored) {
    // An ignored note reports nothing; say why, so silence is not mistaken
    // for a clean bill of health.
    container.appendChild(
      createEmptyState({
        icon: "info",
        title: "Link Guardian ignores this file",
        description: `This note matches ${data.ignored.pattern} in the Link Guardian ignore list, so its links are not checked or edited.`,
        action: {
          label: "Edit ignore list",
          onClick: () =>
            runHostCommand("workbench.action.openSettings", [
              "flow.linkGuardian.ignore",
            ]),
        },
      }),
    );
    return 0;
  }
  const total = data.entries.length + data.ambiguous.length;
  if (total === 0) {
    container.appendChild(
      createEmptyState({
        icon: "check",
        title: "No broken links in this note",
        description:
          "Every link in this note points to something that exists. Link health in the Flow sidebar lists the whole workspace.",
        action: {
          label: "Open Link health",
          // "Show all broken links": focuses the Link health view (ADR 0017).
          onClick: () => runHostCommand("flow.fixBrokenLinks"),
        },
      }),
    );
    return 0;
  }
  if (data.entries.length > 0) {
    container.appendChild(renderBrokenGroups(data.entries, onJump));
  }
  if (data.ambiguous.length > 0) {
    container.appendChild(renderAmbiguous(data.ambiguous, onJump));
  }
  return total;
}

registerIssuesSection({
  id: "broken-links",
  title: "Broken links in this note",
  order: 10,
  mount(container, ctx) {
    const draw = (): void => {
      ctx.setCount(
        renderBrokenLinks(container, report, (path, line) =>
          jumpToSource(path, line),
        ),
      );
    };
    listeners.add(draw);
    draw();
    return {
      dispose() {
        listeners.delete(draw);
        container.replaceChildren();
      },
      refresh: draw,
    };
  },
});

// The host's LinkHealthStore slice for this document. Every link in it is in
// this note, so a jump moves the editor's cursor rather than opening a file.
onHostMessage(MessageType.LINK_HEALTH_DOCUMENT_REPORT, (message, ctx) => {
  const next: BrokenLinksReport = {
    entries: message.entries,
    ambiguous: message.ambiguous,
    ...(message.ignored ? { ignored: message.ignored } : {}),
  };
  setBrokenLinksReport(next, (_sourcePath, lineNumber) => {
    const editor = ctx.getEditor();
    if (!editor) return;
    const pos = findReportedLinkPosition(editor.state.doc, next, lineNumber);
    if (pos !== null) scrollToBlock(editor, pos);
  });
});

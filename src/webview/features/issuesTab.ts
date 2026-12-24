/**
 * Issues tab of the Inspector: broken links and document audit findings as
 * counted sections. The sections register themselves in
 * `core/issuesSections.ts`; this module only lays them out and decides when
 * the whole tab can say "No issues found".
 */
import type { Editor } from "@tiptap/core";
import { registerEditorFeature } from "../core/featureRegistry";
import { registerInspectorTab } from "../core/inspectorTabs";
import {
  listIssuesSections,
  type IssuesSectionInstance,
} from "../core/issuesSections";
import { createBadge, createButton } from "../core/uiDomButtons";
import { createEmptyState } from "../core/uiDomFields";

let currentEditor: () => Editor | null = () => null;

registerEditorFeature("issuesTab", {
  onInit(_editor, ctx) {
    currentEditor = ctx.getEditor;
    return () => {
      currentEditor = () => null;
    };
  },
});

export function mountIssuesTab(
  container: HTMLElement,
  getEditor: () => Editor | null,
): { dispose(): void; refresh(): void } {
  container.classList.add("ui-issues");

  const toolbar = document.createElement("div");
  toolbar.className = "ui-issues-toolbar";
  const recheckButton = createButton({
    label: "Check again",
    variant: "ghost",
    size: "sm",
    iconStart: "refresh",
  });
  toolbar.appendChild(recheckButton);

  const empty = createEmptyState({
    icon: "check",
    title: "No issues found",
    description: "Links and media in this document and workspace look fine.",
  });
  empty.hidden = true;

  const body = document.createElement("div");
  body.className = "ui-issues-body";
  container.append(toolbar, empty, body);

  const counts = new Map<string, number | null>();
  const instances: IssuesSectionInstance[] = [];

  const updateEmpty = (): void => {
    const clean =
      counts.size > 0 && [...counts.values()].every((count) => count === 0);
    empty.hidden = !clean;
    body.hidden = clean;
  };

  for (const section of listIssuesSections()) {
    counts.set(section.id, null);
    const wrapper = document.createElement("section");
    wrapper.className = "ui-issues-section";
    wrapper.dataset.section = section.id;

    const heading = document.createElement("h3");
    heading.className = "ui-list-heading";
    heading.append(section.title);
    const badge = createBadge("", { size: "sm" });
    badge.hidden = true;
    heading.appendChild(badge);

    const content = document.createElement("div");
    content.className = "ui-issues-section-body";
    wrapper.append(heading, content);
    body.appendChild(wrapper);

    instances.push(
      section.mount(content, {
        getEditor,
        setCount: (count) => {
          counts.set(section.id, count);
          badge.hidden = count === null || count === 0;
          badge.textContent = count === null ? "" : String(count);
          updateEmpty();
        },
      }),
    );
  }

  recheckButton.addEventListener("click", () => {
    for (const instance of instances) {
      (instance.recheck ?? instance.refresh)?.call(instance);
    }
  });

  return {
    dispose() {
      for (const instance of instances) instance.dispose();
      container.replaceChildren();
      container.classList.remove("ui-issues");
    },
    refresh() {
      for (const instance of instances) instance.refresh?.();
    },
  };
}

registerInspectorTab({
  id: "issues",
  label: "Issues",
  icon: "warning",
  order: 40,
  mount: (container) => mountIssuesTab(container, () => currentEditor()),
});

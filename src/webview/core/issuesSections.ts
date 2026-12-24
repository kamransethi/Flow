/**
 * Issues tab section registry.
 *
 * The Issues tab in the Inspector shows several kinds of findings (broken
 * links across the workspace, audit findings for this document). Each kind
 * lives in its own feature module and registers a section here, so the tab
 * never imports a feature and features never import each other.
 */
import type { Editor } from "@tiptap/core";

export interface IssuesSectionContext {
  /** The current editor, or null before it is created. */
  getEditor(): Editor | null;
  /**
   * Report how many findings the section shows. `null` means unknown (not
   * scanned yet, still loading or failed), which keeps the tab from claiming
   * there are no issues.
   */
  setCount(count: number | null): void;
}

export interface IssuesSectionInstance {
  dispose(): void;
  /** The document changed or the tab became visible; cheap work only. */
  refresh?(): void;
  /** The user asked to check again. */
  recheck?(): void;
}

export interface IssuesSection {
  id: string;
  title: string;
  /** Lower numbers come first. */
  order: number;
  mount(
    container: HTMLElement,
    ctx: IssuesSectionContext,
  ): IssuesSectionInstance;
}

const sections = new Map<string, IssuesSection>();

export function registerIssuesSection(section: IssuesSection): void {
  sections.set(section.id, section);
}

export function listIssuesSections(): IssuesSection[] {
  return [...sections.values()].sort((a, b) => a.order - b.order);
}

export function clearIssuesSectionsForTest(): void {
  sections.clear();
}

/**
 * Status badge color utilities for the Properties panel.
 * Adapted from Tolaria's statusStyles.ts
 */

export interface StatusStyle {
  bg: string;
  color: string;
}

export const STATUS_STYLES: Record<string, StatusStyle> = {
  Active: {
    bg: "var(--accent-green-light)",
    color: "var(--color-success)",
  },
  Done: {
    bg: "var(--accent-blue-light)",
    color: "var(--color-accent)",
  },
  Paused: {
    bg: "var(--accent-yellow-light)",
    color: "var(--color-warning)",
  },
  Archived: {
    bg: "var(--accent-blue-light)",
    color: "var(--color-fg-subtle)",
  },
  Dropped: {
    bg: "var(--accent-red-light)",
    color: "var(--color-danger)",
  },
  Open: {
    bg: "var(--accent-green-light)",
    color: "var(--color-success)",
  },
  Closed: {
    bg: "var(--accent-blue-light)",
    color: "var(--color-fg-subtle)",
  },
  "Not started": {
    bg: "var(--accent-blue-light)",
    color: "var(--color-fg-subtle)",
  },
  Draft: {
    bg: "var(--accent-yellow-light)",
    color: "var(--color-warning)",
  },
  Mixed: {
    bg: "var(--accent-yellow-light)",
    color: "var(--color-warning)",
  },
  Published: {
    bg: "var(--accent-green-light)",
    color: "var(--color-success)",
  },
  "In progress": {
    bg: "var(--accent-purple-light)",
    color: "var(--accent-purple)",
  },
  "In review": {
    bg: "var(--accent-yellow-light)",
    color: "var(--color-warning)",
  },
  Blocked: {
    bg: "var(--accent-red-light)",
    color: "var(--color-danger)",
  },
  Cancelled: {
    bg: "var(--accent-red-light)",
    color: "var(--color-danger)",
  },
  Pending: {
    bg: "var(--accent-yellow-light)",
    color: "var(--color-warning)",
  },
};

export const DEFAULT_STATUS_STYLE: StatusStyle = {
  bg: "var(--color-bg-button)",
  color: "var(--color-fg-subtle)",
};

export const SUGGESTED_STATUSES = [
  "Not started",
  "In progress",
  "In review",
  "Active",
  "Done",
  "Blocked",
  "Paused",
  "Draft",
  "Archived",
];

export function getStatusStyle(status: string): StatusStyle {
  return STATUS_STYLES[status] ?? DEFAULT_STATUS_STYLE;
}

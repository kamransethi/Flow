/**
 * Gap icons: glyphs the codicon font does not ship. Everything else in the UI
 * uses a codicon (icon policy, ux review 6.2). Names here win over codicons in
 * `resolveIcon`.
 *
 * Two sources share one registry:
 *  - Material Symbols paths already drawn in tiptapIcons.ts (viewBox 0 -960 960 960)
 *  - Flow line icons on a 16px grid, stroked with currentColor
 */
import { TIPTAP_ICONS } from "./tiptapIcons";

export interface GapIcon {
  viewBox: string;
  /** Static, trusted SVG markup. Never built from user input. */
  body: string;
}

const MATERIAL_VIEWBOX = "0 -960 960 960";
const GRID_VIEWBOX = "0 0 16 16";

const line = (paths: string): string =>
  `<g fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round">${paths}</g>`;

const TABLE_FRAME_TOP = `<rect x="2" y="2" width="12" height="6" rx="1"/><path d="M2 5h12"/>`;
const TABLE_FRAME_LEFT = `<rect x="2" y="2" width="6" height="12" rx="1"/><path d="M5 2v12"/>`;

const material = (name: string): GapIcon => ({
  viewBox: MATERIAL_VIEWBOX,
  body: TIPTAP_ICONS[name],
});

export const GAP_ICONS: Readonly<Record<string, GapIcon>> = {
  underline: material("underline"),
  heading: material("heading"),
  emoji: material("emoji"),
  table: material("table"),
  "git-branch": material("git-branch"),
  "plain-text": {
    viewBox: GRID_VIEWBOX,
    body: line(`<path d="M3 4.5V3h10v1.5M8 3v10M6 13h4"/>`),
  },
  "table-row-insert": {
    viewBox: GRID_VIEWBOX,
    body: line(`${TABLE_FRAME_TOP}<path d="M8 10v4M6 12h4"/>`),
  },
  "table-row-delete": {
    viewBox: GRID_VIEWBOX,
    body: line(`${TABLE_FRAME_TOP}<path d="M6.5 10.5l3 3M9.5 10.5l-3 3"/>`),
  },
  "table-column-insert": {
    viewBox: GRID_VIEWBOX,
    body: line(`${TABLE_FRAME_LEFT}<path d="M12 6v4M10 8h4"/>`),
  },
  "table-column-delete": {
    viewBox: GRID_VIEWBOX,
    body: line(`${TABLE_FRAME_LEFT}<path d="M10.5 6.5l3 3M13.5 6.5l-3 3"/>`),
  },
  "table-row-insert-above": {
    viewBox: GRID_VIEWBOX,
    body: line(
      `<rect x="2" y="8" width="12" height="6" rx="1"/><path d="M2 11h12M8 2v4M6 4h4"/>`,
    ),
  },
  "table-row-insert-below": {
    viewBox: GRID_VIEWBOX,
    body: line(`${TABLE_FRAME_TOP}<path d="M8 10v4M6 12h4"/>`),
  },
  "table-column-insert-left": {
    viewBox: GRID_VIEWBOX,
    body: line(
      `<rect x="8" y="2" width="6" height="12" rx="1"/><path d="M11 2v12M2 8h4M4 6v4"/>`,
    ),
  },
  "table-column-insert-right": {
    viewBox: GRID_VIEWBOX,
    body: line(`${TABLE_FRAME_LEFT}<path d="M12 6v4M10 8h4"/>`),
  },
  "table-delete": {
    viewBox: GRID_VIEWBOX,
    body: line(
      `<rect x="2" y="2" width="12" height="12" rx="1" stroke-dasharray="2 2"/><path d="M5.5 5.5l5 5M10.5 5.5l-5 5"/>`,
    ),
  },
  "table-row-move-up": {
    viewBox: GRID_VIEWBOX,
    body: line(
      `<rect x="2" y="9" width="12" height="4" rx="1"/><path d="M8 7V2M6 4l2-2 2 2"/>`,
    ),
  },
  "table-row-move-down": {
    viewBox: GRID_VIEWBOX,
    body: line(
      `<rect x="2" y="3" width="12" height="4" rx="1"/><path d="M8 9v5M6 12l2 2 2-2"/>`,
    ),
  },
  "table-column-move-left": {
    viewBox: GRID_VIEWBOX,
    body: line(
      `<rect x="9" y="2" width="4" height="12" rx="1"/><path d="M7 8H2M4 6L2 8l2 2"/>`,
    ),
  },
  "table-column-move-right": {
    viewBox: GRID_VIEWBOX,
    body: line(
      `<rect x="3" y="2" width="4" height="12" rx="1"/><path d="M9 8h5M12 6l2 2-2 2"/>`,
    ),
  },
  "table-header-row": {
    viewBox: GRID_VIEWBOX,
    body: line(
      `<rect x="2" y="2" width="12" height="12" rx="1"/><path d="M2 6h12M2 10h12M8 6v8"/><path d="M2 4h12" stroke-width="2.5"/>`,
    ),
  },
  "table-to-panels": {
    viewBox: GRID_VIEWBOX,
    body: line(
      `<rect x="2" y="3" width="5" height="10" rx="1"/><rect x="9" y="3" width="5" height="10" rx="1"/>`,
    ),
  },
  "table-from-panels": {
    viewBox: GRID_VIEWBOX,
    body: line(
      `<rect x="2" y="3" width="12" height="10" rx="1"/><path d="M2 8h12M8 3v10"/>`,
    ),
  },
  "text-align-left": {
    viewBox: GRID_VIEWBOX,
    body: line(`<path d="M2 3h12M2 6.5h7M2 10h12M2 13.5h7"/>`),
  },
  "text-align-centre": {
    viewBox: GRID_VIEWBOX,
    body: line(`<path d="M2 3h12M4.5 6.5h7M2 10h12M4.5 13.5h7"/>`),
  },
  "text-align-right": {
    viewBox: GRID_VIEWBOX,
    body: line(`<path d="M2 3h12M7 6.5h7M2 10h12M7 13.5h7"/>`),
  },
  "sort-az": {
    viewBox: GRID_VIEWBOX,
    body: line(
      `<path d="M2 7l2-5 2 5M2.8 5.5h2.4M2 9h4l-4 5h4M12 2v12M10 12l2 2 2-2"/>`,
    ),
  },
  "sort-za": {
    viewBox: GRID_VIEWBOX,
    body: line(
      `<path d="M2 2h4L2 7h4M2 14l2-5 2 5M2.8 12.5h2.4M12 2v12M10 12l2 2 2-2"/>`,
    ),
  },
  "flow-logo": {
    viewBox: GRID_VIEWBOX,
    body: line(
      `<path d="M2 5.5c2-2 4-2 6 0s4 2 6 0M2 10.5c2-2 4-2 6 0s4 2 6 0"/>`,
    ),
  },
};

export function isGapIcon(name: string): boolean {
  return Object.prototype.hasOwnProperty.call(GAP_ICONS, name);
}

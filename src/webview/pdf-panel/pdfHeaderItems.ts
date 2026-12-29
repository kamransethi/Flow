/** Declared measured-overflow items for the PDF PanelShell header (ADR 0042). */
import type { PanelShellDomItem } from "../core/uiDomPanels";
import { ZOOM_LABELS } from "../core/panelZoom";

export interface PdfHeaderElements {
  sidebarToggle: HTMLButtonElement;
  prevPage: HTMLButtonElement;
  nextPage: HTMLButtonElement;
  pageInput: HTMLInputElement;
  pageCount: HTMLElement;
  findToggle: HTMLButtonElement;
  zoomOut: HTMLButtonElement;
  zoomReadout: HTMLButtonElement;
  zoomIn: HTMLButtonElement;
  highlightButton: HTMLButtonElement;
  textButton: HTMLButtonElement;
}

export function pdfHeaderItems(el: PdfHeaderElements): PanelShellDomItem[] {
  return [
    {
      id: "outline",
      slot: "leading",
      node: el.sidebarToggle,
      tier: "secondary",
      menuGroup: "View",
      label: "Toggle outline",
      icon: "list-tree",
      rank: 10,
      checked: () => el.sidebarToggle.getAttribute("aria-pressed") === "true",
    },
    {
      id: "page.prev",
      slot: "primary",
      node: el.prevPage,
      tier: "essential",
      unit: "page",
      menuGroup: "Page",
      label: "Previous page",
      icon: "chevron-left",
      rank: 50,
    },
    {
      id: "page.input",
      slot: "primary",
      node: el.pageInput,
      tier: "essential",
      unit: "page",
      menuGroup: "Page",
      label: "Page number",
      rank: 50,
      neverFold: true,
      onSelect: () => el.pageInput.focus(),
    },
    {
      id: "page.count",
      slot: "primary",
      node: el.pageCount,
      tier: "essential",
      unit: "page",
      menuGroup: "Page",
      label: () => el.pageCount.textContent?.trim() || "Page count",
      rank: 50,
      hideInMenu: true,
    },
    {
      id: "page.next",
      slot: "primary",
      node: el.nextPage,
      tier: "essential",
      unit: "page",
      menuGroup: "Page",
      label: "Next page",
      icon: "chevron-right",
      rank: 50,
    },
    {
      id: "find",
      slot: "primary",
      node: el.findToggle,
      tier: "standard",
      menuGroup: "Find",
      label: "Find in PDF",
      icon: "search",
      rank: 10,
      checked: () => el.findToggle.getAttribute("aria-pressed") === "true",
    },
    {
      id: "zoom.out",
      slot: "zoom",
      node: el.zoomOut,
      tier: "essential",
      unit: "zoom",
      menuGroup: "Zoom",
      label: ZOOM_LABELS.zoomOut,
      icon: "zoom-out",
      rank: 20,
      compact: "hide",
    },
    {
      id: "zoom.readout",
      slot: "zoom",
      node: el.zoomReadout,
      tier: "essential",
      unit: "zoom",
      menuGroup: "Zoom",
      label: "Zoom presets",
      rank: 20,
      compact: "min",
    },
    {
      id: "zoom.in",
      slot: "zoom",
      node: el.zoomIn,
      tier: "essential",
      unit: "zoom",
      menuGroup: "Zoom",
      label: ZOOM_LABELS.zoomIn,
      icon: "zoom-in",
      rank: 20,
      compact: "hide",
    },
    {
      id: "annotate.highlight",
      slot: "actions",
      node: el.highlightButton,
      tier: "secondary",
      menuGroup: "Annotate",
      label: "Highlight text",
      icon: "edit",
      rank: 10,
      checked: () => el.highlightButton.getAttribute("aria-pressed") === "true",
    },
    {
      id: "annotate.text",
      slot: "actions",
      node: el.textButton,
      tier: "secondary",
      menuGroup: "Annotate",
      label: "Add a text note",
      icon: "symbol-string",
      rank: 20,
      checked: () => el.textButton.getAttribute("aria-pressed") === "true",
    },
  ];
}

export function setPressedState(
  btn: HTMLButtonElement,
  pressed: boolean,
): void {
  btn.setAttribute("aria-pressed", String(pressed));
  btn.classList.toggle("ui-icon-button-pressed", pressed);
}

/**
 * Flow Office viewer chrome: the shared PanelShell header, find popup and
 * workspace shared by the DOCX and PPTX viewers. Plain DOM built from the
 * shared Flow primitives and styled with Flow tokens in office-panel.css.
 */
import type { OfficeFileType } from "../../shared/payloads/officePayloads";
import {
  createButton,
  createIcon,
  createIconButton,
} from "../core/uiDomButtons";
import { createInput } from "../core/uiDomFields";
import {
  createPanelFindBar,
  type PanelFindBarHandle,
  type PanelFindBarHandlers,
} from "../core/panelFindBar";
import { createPanelShell } from "../core/uiDomPanels";
import { ZOOM_LABELS, formatZoom } from "../core/panelZoom";
import { deriveDocTitle } from "../shared/panelTitle";

export { deriveDocTitle };

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export interface OfficeChrome {
  el: HTMLElement;
  body: HTMLElement;
  viewerHost: HTMLElement;
  findBar: PanelFindBarHandle;
  findPopup: HTMLElement;
  findInput: HTMLInputElement;
  findResult: HTMLElement;
  findPrevButton: HTMLButtonElement;
  findNextButton: HTMLButtonElement;
  findCloseButton: HTMLButtonElement;
  findButton: HTMLButtonElement;
  pageInput: HTMLInputElement;
  pageCount: HTMLElement;
  navPrev: HTMLButtonElement;
  navNext: HTMLButtonElement;
  zoomOutButton: HTMLButtonElement;
  zoomReadout: HTMLButtonElement;
  zoomInButton: HTMLButtonElement;
  presentButton: HTMLButtonElement;
  statusFind: HTMLElement;
  setDocument(fileType: OfficeFileType, fileName: string): void;
  setNavLabels(fileType: OfficeFileType): void;
  setPageStatus(noun: string, current: number, total: number): void;
  setZoomStatus(text: string): void;
  setFindStatus(text: string, active: boolean): void;
  setControlsEnabled(enabled: boolean): void;
}

export function buildOfficeChrome(
  findHandlers: PanelFindBarHandlers = {
    onPrev: () => undefined,
    onNext: () => undefined,
    onInput: () => undefined,
  },
): OfficeChrome {
  const viewerHost = el("div", "office-viewer-host");
  const findBar = createPanelFindBar({
    prefix: "office",
    ariaLabel: "Find in document",
    navDisabled: true,
    onPrev: findHandlers.onPrev,
    onNext: findHandlers.onNext,
    onInput: findHandlers.onInput,
    onOpen: findHandlers.onOpen,
    onClose: findHandlers.onClose,
    canOpen: findHandlers.canOpen,
  });
  const findButton = findBar.toggle;
  const findPopup = findBar.el;
  const findInput = findBar.input;
  const findResult = findBar.result;
  const findPrevButton = findBar.prevButton;
  const findNextButton = findBar.nextButton;
  const findCloseButton = findBar.closeButton;

  const body = el("div", "office-body");
  body.append(viewerHost, findPopup);

  const pageInput = createInput({
    type: "number",
    size: "sm",
    className: "office-page-input",
    ariaLabel: "Page number",
  });
  pageInput.min = "1";
  pageInput.value = "1";
  pageInput.title = "Page number";
  pageInput.disabled = true;

  const pageCount = el("span", "office-page-count", "/ –");
  const navPrev = createIconButton({
    icon: "chevron-left",
    label: "Previous page",
    size: "sm",
    disabled: true,
  });
  const navNext = createIconButton({
    icon: "chevron-right",
    label: "Next page",
    size: "sm",
    disabled: true,
  });

  const zoomOutButton = createIconButton({
    icon: "zoom-out",
    label: ZOOM_LABELS.zoomOut,
    size: "sm",
    disabled: true,
  });
  const zoomReadout = createButton({
    label: formatZoom(1),
    variant: "ghost",
    size: "sm",
    iconEnd: "chevron-down",
    extraClass: "office-zoom-readout",
    title: "Zoom presets: Fit width, Fit page, 100%, 200%",
    disabled: true,
  });
  zoomReadout.setAttribute("aria-haspopup", "menu");
  zoomReadout.setAttribute("aria-expanded", "false");
  const zoomInButton = createIconButton({
    icon: "zoom-in",
    label: ZOOM_LABELS.zoomIn,
    size: "sm",
    disabled: true,
  });
  const presentButton = createButton({
    label: "Present",
    iconStart: "play",
    variant: "primary",
    size: "sm",
    title: "Present deck in fullscreen",
    extraClass: "office-present-btn",
    disabled: true,
  });
  presentButton.setAttribute("aria-label", "Present");
  presentButton.hidden = true;

  const statusPageIcon = el("span", "office-sb-icon");
  statusPageIcon.append(createIcon("file-doc", 14));
  const statusPage = el("span", "office-sb-item", "Page 1 of 1");
  statusPage.prepend(statusPageIcon);
  const statusZoom = el("span", "office-sb-item", "100%");
  const statusFind = el("span", "office-sb-item office-sb-find");
  statusFind.hidden = true;

  const workspace = el("main", "office-workspace");
  workspace.append(body);

  const shell = createPanelShell({
    title: "Document",
    mark: "file-doc",
    items: [
      {
        id: "page.prev",
        slot: "primary",
        node: navPrev,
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
        node: pageInput,
        tier: "essential",
        unit: "page",
        menuGroup: "Page",
        label: () => pageInput.getAttribute("aria-label") ?? "Page number",
        rank: 50,
        neverFold: true,
        onSelect: () => pageInput.focus(),
      },
      {
        id: "page.count",
        slot: "primary",
        node: pageCount,
        tier: "essential",
        unit: "page",
        menuGroup: "Page",
        label: () => pageCount.textContent?.trim() || "Page count",
        rank: 50,
        hideInMenu: true,
      },
      {
        id: "page.next",
        slot: "primary",
        node: navNext,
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
        node: findButton,
        tier: "standard",
        menuGroup: "Find",
        label: "Find in document",
        icon: "search",
        rank: 10,
        checked: () => findButton.getAttribute("aria-pressed") === "true",
      },
      {
        id: "zoom.out",
        slot: "zoom",
        node: zoomOutButton,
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
        node: zoomReadout,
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
        node: zoomInButton,
        tier: "essential",
        unit: "zoom",
        menuGroup: "Zoom",
        label: ZOOM_LABELS.zoomIn,
        icon: "zoom-in",
        rank: 20,
        compact: "hide",
      },
      {
        id: "present",
        slot: "export",
        node: presentButton,
        tier: "commit",
        menuGroup: "Present",
        label: "Present",
        icon: "play",
        dropLabel: true,
        labelRank: 100,
      },
    ],
    statusStart: [statusPage, statusZoom, statusFind],
    body: workspace,
  });
  shell.el.classList.add("office-shell");

  let currentFileType: OfficeFileType | null = null;
  let controlsLoaded = false;

  const setNavLabels = (fileType: OfficeFileType): void => {
    const noun = fileType === "docx" ? "page" : "slide";
    navPrev.setAttribute("aria-label", `Previous ${noun}`);
    navPrev.title = `Previous ${noun}`;
    navNext.setAttribute("aria-label", `Next ${noun}`);
    navNext.title = `Next ${noun}`;
    pageInput.setAttribute(
      "aria-label",
      `${noun[0].toUpperCase()}${noun.slice(1)} number`,
    );
    pageInput.title = `${noun[0].toUpperCase()}${noun.slice(1)} number`;
  };

  const chrome: OfficeChrome = {
    el: shell.el,
    body,
    viewerHost,
    findBar,
    findPopup,
    findInput,
    findResult,
    findPrevButton,
    findNextButton,
    findCloseButton,
    findButton,
    pageInput,
    pageCount,
    navPrev,
    navNext,
    zoomOutButton,
    zoomReadout,
    zoomInButton,
    presentButton,
    statusFind,
    setDocument(fileType, fileName) {
      currentFileType = fileType;
      const isPptx = fileType === "pptx";
      shell.setMark(isPptx ? "file-ppt" : "file-doc");
      shell.setTitle(deriveDocTitle(fileName), fileName);
      statusPageIcon.replaceChildren(
        createIcon(isPptx ? "file-ppt" : "file-doc", 14),
      );
      presentButton.hidden = !isPptx;
      setNavLabels(fileType);
      chrome.setControlsEnabled(controlsLoaded);
      shell.refreshOverflow();
    },
    setNavLabels,
    setPageStatus(noun, current, total) {
      statusPage.lastChild!.textContent = `${noun} ${current} of ${total}`;
    },
    setZoomStatus(text) {
      statusZoom.textContent = text;
    },
    setFindStatus(text, active) {
      statusFind.textContent = text;
      statusFind.hidden = !text;
      findButton.setAttribute("aria-pressed", String(active));
      findButton.classList.toggle("is-active", active);
    },
    setControlsEnabled(enabled) {
      controlsLoaded = enabled;
      pageInput.disabled = !enabled;
      findInput.disabled = !enabled;
      zoomOutButton.disabled = !enabled;
      zoomInButton.disabled = !enabled;
      zoomReadout.disabled = !enabled;
      findButton.disabled = !enabled;
      presentButton.disabled = !enabled || currentFileType !== "pptx";
      if (!enabled) {
        navPrev.disabled = true;
        navNext.disabled = true;
      }
    },
  };
  return chrome;
}

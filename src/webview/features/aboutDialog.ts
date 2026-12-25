/**
 * About dialog: version, build date, update check, dependency versions and
 * links. Opened through the `app.about` editor command (⋯ menu) and the
 * `auxToolbarShowAbout` event.
 *
 * Dependency versions are read from node_modules at build time
 * (`utils/buildInfo.ts`), so they never drift from what is installed.
 */

import { MessageType, postTypedMessage } from "../../shared/messageTypes";
import { URLS } from "../../shared/urls";
import { PRODUCT } from "../../shared/productIdentity";
import { DialogSystem } from "../core/dialogSystem";
import { createButton, createIcon } from "../core/uiDomButtons";
import { createInlineError, createInlineStatus } from "../core/uiDomFields";
import { registerEditorCommand } from "../core/editorCommands";
import { onExtensionEvent } from "../core/extensionEventBus";
import { getBuildDate, getDependencyVersions } from "../utils/buildInfo";

type UpdateState =
  | { state: "idle" }
  | { state: "checking" }
  | { state: "up-to-date" }
  | { state: "available"; version: string; releaseUrl: string }
  | { state: "error"; message: string };

function aboutSpan(className: string, text: string): HTMLSpanElement {
  const span = document.createElement("span");
  span.className = className;
  span.textContent = text;
  return span;
}

function aboutRow(label: string, value: string): HTMLElement {
  const row = document.createElement("div");
  row.className = "about-modal-version";
  row.append(
    aboutSpan("about-modal-label", label),
    aboutSpan("about-modal-value", value),
  );
  return row;
}

function aboutSection(title: string): HTMLElement {
  const el = document.createElement("div");
  el.className = "about-modal-section-title";
  el.textContent = title;
  return el;
}

function aboutDivider(): HTMLElement {
  const el = document.createElement("div");
  el.className = "about-modal-divider";
  return el;
}

function aboutLink(icon: string, label: string, url: string): HTMLElement {
  const link = document.createElement("a");
  link.className = "about-modal-link";
  link.setAttribute("data-url", url);
  link.append(createIcon(icon, 14), label);
  link.addEventListener("click", (e) => {
    e.preventDefault();
    postTypedMessage(MessageType.OPEN_EXTERNAL_LINK, { url });
  });
  return link;
}

function isUpdateState(value: unknown): value is UpdateState {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as { state?: unknown }).state === "string"
  );
}

/** Opens the About dialog and starts an update check. */
export function showAboutDialog(): void {
  const version =
    document.body.getAttribute("data-extension-version") || "unknown";
  const buildDate = getBuildDate();

  const checkForUpdate = (): void => {
    postTypedMessage(MessageType.CHECK_FOR_UPDATE, {});
  };

  const updateSlot = document.createElement("div");
  const releasesLink = document.createElement("div");
  releasesLink.className = "about-modal-releases-link";
  releasesLink.appendChild(
    aboutLink("cloud-download", "View all releases", URLS.releases),
  );

  const links = document.createElement("div");
  links.className = "about-modal-links";
  links.append(
    aboutLink("book", "Documentation", URLS.docs),
    aboutLink("history", "Changelog", URLS.changelog),
    aboutLink("star-empty", "Features", URLS.features),
    aboutLink("bug", "Report an issue", URLS.issues),
    aboutLink("comment-discussion", "Community discussions", URLS.discussions),
  );

  const updatesEnabled = document.body.dataset.autoUpdateEnabled === "true";

  const body = document.createElement("div");
  body.append(
    aboutSection("About"),
    aboutRow("Version", version),
    aboutRow("Build date", buildDate),
    aboutRow("License", "AGPL-3.0"),
    aboutSpan(
      "about-modal-label",
      "Built with ❤️ for Markdown lovers, by Flux Software and the Flow contributors",
    ),
    ...(updatesEnabled
      ? [aboutDivider(), aboutSection("Updates"), updateSlot, releasesLink]
      : []),
    aboutDivider(),
    aboutSection("Dependencies"),
    ...getDependencyVersions().map((dep) => aboutRow(dep.name, dep.version)),
    aboutDivider(),
    links,
  );

  const messageHandler = (e: MessageEvent) => {
    const data = e.data as { type?: unknown; state?: unknown } | null;
    if (
      data?.type === MessageType.UPDATE_STATE_CHANGED &&
      isUpdateState(data.state)
    ) {
      renderUpdate(data.state);
    }
  };

  const handle = DialogSystem.openForm({
    title: `About ${PRODUCT.name}`,
    body,
    mode: "info",
  });
  void handle.result.then(() => {
    window.removeEventListener("message", messageHandler);
  });

  function renderUpdate(next: UpdateState): void {
    const checkAgain = (label: string): HTMLElement =>
      createButton({
        label,
        variant: "secondary",
        size: "sm",
        onClick: checkForUpdate,
      });

    switch (next.state) {
      case "checking":
        updateSlot.replaceChildren(
          createInlineStatus("saving", "Checking for updates…"),
        );
        break;
      case "up-to-date":
        updateSlot.replaceChildren(
          aboutRow("Latest version", version),
          checkAgain("Check again"),
        );
        break;
      case "available":
        updateSlot.replaceChildren(
          aboutRow("New version available", next.version),
          createButton({
            label: "Open release page",
            variant: "secondary",
            size: "sm",
            onClick: () => {
              postTypedMessage(MessageType.START_UPDATE, {});
              handle.close();
            },
          }),
          createButton({
            label: "Dismiss",
            variant: "ghost",
            size: "sm",
            onClick: () => {
              postTypedMessage(MessageType.DISMISS_UPDATE, {});
              renderUpdate({ state: "idle" });
            },
          }),
        );
        break;
      case "error":
        updateSlot.replaceChildren(
          createInlineError({
            message: "Couldn't check for updates.",
            reason: next.message ?? "Unknown error.",
            onRetry: checkForUpdate,
          }),
        );
        break;
      default:
        updateSlot.replaceChildren(
          aboutSpan(
            "about-modal-label",
            "Check for updates from GitHub releases.",
          ),
          checkAgain("Check for updates"),
        );
    }
  }

  if (!updatesEnabled) return;
  renderUpdate({ state: "checking" });
  window.addEventListener("message", messageHandler);
  checkForUpdate();
}

registerEditorCommand({
  id: "app.about",
  run: () => showAboutDialog(),
});

onExtensionEvent("auxToolbarShowAbout", () => showAboutDialog());

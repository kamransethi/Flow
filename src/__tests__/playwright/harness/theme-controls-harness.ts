/**
 * Production DOM controls for the theme contrast acceptance screenshots
 * (spec 204-theme-contrast). Query: `?theme=light|dark&preset=<id>`.
 */
import { createButton, createChip } from "../../../webview/core/uiDomButtons";
import { createSwitch } from "../../../webview/core/uiDomControls";
import { createField, createInput } from "../../../webview/core/uiDomFields";
import { applyFlowMode } from "../../../webview/shared/flowTheme";
import { toFlowThemePreset } from "../../../shared/flowThemePresets";

const params = new URLSearchParams(window.location.search);
applyFlowMode(
  params.get("theme") === "dark" ? "dark" : "light",
  toFlowThemePreset(params.get("preset") ?? "warm-editorial"),
);

const root = document.getElementById("controls-root");
if (!root) throw new Error("#controls-root missing");

function row(...children: Node[]): HTMLDivElement {
  const el = document.createElement("div");
  el.className = "theme-controls-row";
  el.append(...children);
  return el;
}

const primary = createButton({ label: "Primary action", variant: "primary" });
primary.dataset.check = "primary";
const secondary = createButton({ label: "Secondary", variant: "secondary" });
const danger = createButton({
  label: "Delete permanently",
  variant: "danger",
  solid: true,
});
danger.dataset.check = "danger";

const titleInput = createInput({ placeholder: "Untitled note" });
const titleField = createField({ label: "Note title", control: titleInput });
titleField.classList.add("theme-controls-field");

const switchOn = createSwitch({ label: "Enabled switch", checked: true });
const switchOff = createSwitch({ label: "Off switch", checked: false });

const info = createChip({ label: "Info chip", variant: "info" });
const warning = createChip({ label: "Warning chip", variant: "warning" });
const selected = createChip({
  label: "Selected chip",
  variant: "accent",
  selected: true,
});

const card = document.createElement("div");
card.className = "theme-controls-card";
card.append(
  row(primary, secondary, danger),
  row(titleField),
  row(switchOn, switchOff),
  row(info, warning, selected),
);
root.replaceChildren(card);
document.body.dataset.controlsReady = "true";

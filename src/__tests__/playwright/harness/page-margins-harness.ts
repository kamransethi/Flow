/**
 * Wide-page margins harness (spec 215): mounts the production page-margins
 * module on a paper card with the real webview CSS.
 */
import {
  observePageMargins,
  updatePageMarginSettings,
} from "../../../webview/utils/pageMargins";

const params = new URLSearchParams(window.location.search);
const threshold = Number(params.get("threshold") ?? "1000");
const side = Number(params.get("side") ?? "96");
const top = Number(params.get("top") ?? "64");

updatePageMarginSettings({ threshold, side, top });
observePageMargins();

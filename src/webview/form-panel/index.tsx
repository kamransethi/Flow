/**
 * Entry point of the form-panel bundle.
 *
 * Panel mode (the host set FLOW_FORM_INIT): mount the designer. Forms have no
 * off-screen SVG preview codec (previewCodec: null), so library mode does
 * nothing: the note's form embed card renders the schema live instead.
 */
import "./form-panel.css";
import "./form-dark.css";
import type { FormPanelInit } from "./mountFormPanel";

declare global {
  interface Window {
    FLOW_FORM_INIT?: FormPanelInit;
  }
}

const init = window.FLOW_FORM_INIT;
if (init) {
  void import("./mountFormPanel").then((m) => m.mountFormPanel(init));
}

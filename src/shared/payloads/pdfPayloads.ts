/** Payloads of the PDF viewer messages (ADR 0014). */

/** Host → viewer: the file to show. */
export interface PdfPanelLoadPayload {
  /** Raw PDF bytes (structured-clone transfer, no base64 overhead). */
  bytes: Uint8Array;
  fileName: string;
  /** `#page=N`-style open parameters, without the leading `#`. */
  fragment: string;
  /** Pages to draw ahead of the visible ones (`pdf.preRenderPages`). */
  preRenderPages: number;
  /** Reloading the same file (revert): keep the reader's place. */
  reload?: boolean;
}

/** Viewer → host: what pdf.js reports about the open document. */
export interface PdfDocInfoPayload {
  editable: boolean;
  encrypted: boolean;
  signed: boolean;
}

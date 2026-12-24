/** Payloads of the Office Open XML viewer messages (spec 180). */

export type OfficeFileType = "docx" | "pptx";

/** Host → viewer: the file to show, or the reason the host could not load it. */
export interface OfficePanelLoadPayload {
  /** Raw Office bytes (structured-clone transfer, no base64 overhead). Absent when `error` is set. */
  bytes?: Uint8Array;
  fileName: string;
  fileType: OfficeFileType;
  /** Human-readable reason the file was not loaded. */
  error?: string;
}

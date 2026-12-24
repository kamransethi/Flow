/**
 * When a PDF may be saved in place, and what to say when it may not.
 *
 * Saving writes the user's highlights and notes into the file as an
 * incremental update. That is safe for an ordinary PDF, but:
 *  - a read-only file (or a read-only file system such as a git: diff) can't
 *    be written;
 *  - a digitally signed PDF would then show as "changed after signing";
 *  - an encrypted PDF is usually locked down on purpose.
 * Those are routed to "Save a copy" instead; the original is never touched.
 */

import * as vscode from "vscode";

export type PdfProtection = "readonly" | "signed" | "encrypted";

export interface PdfFacts {
  encrypted: boolean;
  signed: boolean;
}

export async function getPdfProtection(
  uri: vscode.Uri,
  facts: PdfFacts,
): Promise<PdfProtection | null> {
  if (vscode.workspace.fs.isWritableFileSystem(uri.scheme) === false) {
    return "readonly";
  }
  try {
    const stat = await vscode.workspace.fs.stat(uri);
    if (
      stat.permissions !== undefined &&
      (stat.permissions & vscode.FilePermission.Readonly) !== 0
    ) {
      return "readonly";
    }
  } catch {
    // A missing file can still be written; let the write report problems.
  }
  if (facts.signed) return "signed";
  if (facts.encrypted) return "encrypted";
  return null;
}

/** Errors from `workspace.fs.writeFile` that mean "you may not write here". */
export function isPermissionError(err: unknown): boolean {
  const code = (err as { code?: unknown } | null)?.code;
  return (
    typeof code === "string" &&
    ["NoPermissions", "EACCES", "EPERM", "EROFS"].includes(code)
  );
}

export function protectionMessage(reason: PdfProtection): {
  message: string;
  detail: string;
} {
  switch (reason) {
    case "signed":
      return {
        message: "This PDF is digitally signed.",
        detail:
          "Saving your highlights and notes into it would make the signature show as changed. Save them to a copy instead; the signed original stays as it is.",
      };
    case "encrypted":
      return {
        message: "This PDF is encrypted.",
        detail:
          "Your highlights and notes will be saved to a copy; the original stays as it is.",
      };
    case "readonly":
      return {
        message: "This PDF can't be changed.",
        detail:
          "The file is read-only. Your highlights and notes will be saved to a copy.",
      };
  }
}

/** `report.pdf` → `report (annotated).pdf`, next to the original. */
export function defaultCopyName(fileName: string): string {
  const base = fileName.replace(/\.pdf$/i, "");
  return `${base} (annotated).pdf`;
}

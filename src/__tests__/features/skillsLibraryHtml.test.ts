/**
 * Spec 177 characterization of the Skills Library panel webview HTML: CSP
 * directives, shared nonce on scripts, and document structure.
 */
import { buildSkillsLibraryHtml } from "../../features/skillsLibraryHtml";
import { cspNonce, normalizeCsp, parseCsp } from "../helpers/csp";

const webview = {
  cspSource: "vscode-webview:",
  asWebviewUri: (u: { path?: string; fsPath?: string }) => ({
    toString: () => `vscode-webview://${u.fsPath ?? u.path ?? ""}`,
  }),
};
const extensionUri = { path: "/ext", fsPath: "/ext" };

function html(): string {
  return buildSkillsLibraryHtml(
    webview as never,
    extensionUri as never,
    "dark",
  );
}

describe("buildSkillsLibraryHtml — characterization (spec 177)", () => {
  it("ships the expected directive set", () => {
    expect(parseCsp(html())).toBe(
      normalizeCsp(
        "default-src 'none'; style-src 'unsafe-inline' vscode-webview:; " +
          "script-src 'nonce-<nonce>' vscode-webview:; " +
          "img-src vscode-webview: data:; font-src vscode-webview:; " +
          "form-action 'none';",
      ),
    );
  });

  it("keeps the document structure and puts one nonce on every script", () => {
    const out = html();
    const nonce = cspNonce(out);
    expect(out).toContain("<title>Skills Library</title>");
    expect(out).toContain('id="root"');
    expect(out).toContain("window.FLOW_SKILLS_INIT =");
    expect(out).toContain(`<script nonce="${nonce}" src=`);
    for (const tag of out.match(/<script\b[^>]*>/g) ?? []) {
      expect(tag).toContain(`nonce="${nonce}"`);
    }
  });
});

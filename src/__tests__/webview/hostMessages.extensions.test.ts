/** @jest-environment jsdom */
/**
 * Host→webview messages owned by TipTap extensions (ADR 0002): each
 * extension registers its own handler with core/hostMessageRouter instead
 * of messageHandler.ts importing it. Importing the module is what registers.
 */
import {
  dispatchHostMessage,
  type HostMessageContext,
} from "../../webview/core/hostMessageRouter";
import { MessageType } from "../../shared/messageTypes";
import {
  getDisplayTitle,
  getWikilinkCandidates,
  getWikilinkState,
} from "../../webview/extensions/WikilinkNode";
import { getIsBrokenMarkdownFileLink } from "../../webview/extensions/MarkdownFileLinkNode";
import { getSpellSuggestions } from "../../webview/extensions/spellCheck";
import "../../webview/extensions/WikilinkSuggestion";
import "../../webview/extensions/aiExplainExtension";

const ctx: HostMessageContext = {
  getEditor: () => null,
  vscode: { postMessage: jest.fn() },
  getCurrentFrontmatter: () => null,
};

describe("extension-owned host messages", () => {
  it("NOTE_INDEX updates wikilink titles and broken state", () => {
    const handled = dispatchHostMessage(
      {
        type: MessageType.NOTE_INDEX,
        notes: [
          {
            identifier: "notes/Alpha",
            title: "Alpha Title",
            fsPath: "/ws/notes/Alpha.md",
            aliases: [],
            sections: [],
          },
        ],
      },
      ctx,
    );

    expect(handled).toBe(true);
    expect(getDisplayTitle("alpha")).toBe("Alpha Title");
    expect(getWikilinkState("notes/alpha")).toBe("valid");
    expect(getWikilinkState("missing")).toBe("broken");
  });

  it("NOTE_INDEX resolves wikilinks with the shared rule, flagging ambiguity", () => {
    const note = (identifier: string, title: string) => ({
      identifier,
      title,
      fsPath: `/ws/${identifier}.md`,
      aliases: [],
      sections: [],
    });
    dispatchHostMessage(
      {
        type: MessageType.NOTE_INDEX,
        notes: [
          note("docs/readme", "Docs Readme"),
          note("api/readme", "API Readme"),
          note("guides/setup", "Getting Started"),
        ],
        documentPath: "docs/guide.md",
      },
      ctx,
    );
    // Regression: the editor showed [[readme]] as a plain valid link while
    // it silently opened whichever readme came first.
    expect(getWikilinkState("readme")).toBe("ambiguous");
    expect(getWikilinkCandidates("readme")).toEqual([
      "api/readme",
      "docs/readme",
    ]);
    // Nearest to docs/guide.md wins for display (and navigation).
    expect(getDisplayTitle("readme")).toBe("Docs Readme");
    // A path-qualified link is unambiguous.
    expect(getWikilinkState("api/readme")).toBe("valid");
    expect(getWikilinkCandidates("api/readme")).toEqual([]);
    // The host resolves titles; the editor used to call them broken.
    expect(getWikilinkState("getting started")).toBe("valid");
  });

  it("MARKDOWN_LINK_TITLE records a markdown file link's broken state", () => {
    dispatchHostMessage(
      {
        type: MessageType.MARKDOWN_LINK_TITLE,
        path: "docs/gone.md",
        title: "Gone",
        broken: true,
      },
      ctx,
    );
    expect(getIsBrokenMarkdownFileLink("docs/gone.md")).toBe(true);
  });

  it("SPELL_CHECK_RESULTS feeds the spell-check suggestions", () => {
    dispatchHostMessage(
      {
        type: MessageType.SPELL_CHECK_RESULTS,
        errors: [{ from: 1, to: 4, word: "teh", suggestions: ["the"] }],
      },
      ctx,
    );
    expect(getSpellSuggestions("teh")).toContain("the");
  });

  it.each([
    MessageType.AI_EXPLAIN_RESULT,
    MessageType.AI_EXPLAIN_CHUNK,
    MessageType.AI_EXPLAIN_DONE,
    MessageType.IMAGE_ASK_RESULT,
  ])("%s is handled by the AI explain extension", (type) => {
    expect(dispatchHostMessage({ type }, ctx)).toBe(true);
  });
});

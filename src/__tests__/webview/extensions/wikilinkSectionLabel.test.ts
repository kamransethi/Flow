/** @jest-environment jsdom */
/**
 * `[[note#Heading]]` chips show a host-resolved "Doc title › Section" label
 * (WIKILINK_TITLE); a link without a fragment never asks the host.
 */
import {
  getDisplayTitle,
  setWikilinkTitleMap,
} from "../../../webview/extensions/WikilinkNode";
import { onExtensionEvent } from "../../../webview/core/extensionEventBus";
import {
  dispatchHostMessage,
  type HostMessageContext,
} from "../../../webview/core/hostMessageRouter";
import { MessageType } from "../../../shared/messageTypes";

const ctx: HostMessageContext = {
  getEditor: () => null,
  vscode: { postMessage: () => undefined },
  getCurrentFrontmatter: () => null,
};

describe("wikilink section labels", () => {
  const requested: string[] = [];
  beforeAll(() => {
    onExtensionEvent("wikilink:getTitle", ({ identifier }) =>
      requested.push(identifier),
    );
  });
  beforeEach(() => {
    requested.length = 0;
    setWikilinkTitleMap(new Map([["other", "Other Doc"]]));
  });

  it("does not ask the host for a link without a fragment", () => {
    expect(getDisplayTitle("other")).toBe("Other Doc");
    expect(requested).toEqual([]);
  });

  it("shows the note title until the host label arrives, then the label", () => {
    expect(getDisplayTitle("other#Setting")).toBe("Other Doc");
    expect(requested).toEqual(["other#Setting"]);
    getDisplayTitle("other#Setting");
    expect(requested).toEqual(["other#Setting"]);

    dispatchHostMessage(
      {
        type: MessageType.WIKILINK_TITLE,
        identifier: "other#Setting",
        title: "Other Doc › Setting",
        broken: false,
      },
      ctx,
    );
    expect(getDisplayTitle("other#Setting")).toBe("Other Doc › Setting");
  });

  it("re-requests cached labels on a new note index, keeping the old label meanwhile", () => {
    dispatchHostMessage(
      {
        type: MessageType.WIKILINK_TITLE,
        identifier: "other#Next",
        title: "Other Doc › Next",
        broken: false,
      },
      ctx,
    );
    requested.length = 0;
    dispatchHostMessage(
      {
        type: MessageType.NOTE_INDEX,
        notes: [
          {
            identifier: "other",
            title: "Other Doc",
            fsPath: "/w/other.md",
            aliases: [],
            sections: [],
          },
        ],
      },
      ctx,
    );
    expect(requested).toContain("other#Next");
    expect(getDisplayTitle("other#Next")).toBe("Other Doc › Next");
  });
});

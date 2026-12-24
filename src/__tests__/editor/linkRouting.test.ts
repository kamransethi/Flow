/**
 * Spec 196: one OPEN_EXTERNAL_LINK / OPEN_FILE_LINK dispatcher shared by
 * panels, file editors and the main editor router.
 */
jest.mock("../../editor/utils/linkNavigation", () => ({
  openExternalLinkUrl: jest.fn(),
  openFileLinkTarget: jest.fn(),
}));

import * as linkNavigation from "../../editor/utils/linkNavigation";
import { handleLinkMessage } from "../../editor/utils/linkRouting";
import { MessageType } from "../../shared/messageTypes";

const document = {
  uri: { scheme: "file", fsPath: "/ws/note.md", path: "/ws/note.md" },
};

beforeEach(() => jest.clearAllMocks());

describe("handleLinkMessage", () => {
  it("routes OPEN_EXTERNAL_LINK through the shared external URL validator", () => {
    expect(
      handleLinkMessage({
        type: MessageType.OPEN_EXTERNAL_LINK,
        url: "https://example.com",
      }),
    ).toBe(true);
    expect(linkNavigation.openExternalLinkUrl).toHaveBeenCalledWith(
      "https://example.com",
    );
  });

  it("routes OPEN_FILE_LINK relative to the provided document", () => {
    expect(
      handleLinkMessage(
        { type: MessageType.OPEN_FILE_LINK, path: "./target.md" },
        document as never,
      ),
    ).toBe(true);
    expect(linkNavigation.openFileLinkTarget).toHaveBeenCalledWith(
      "./target.md",
      document,
    );
  });

  it("consumes OPEN_FILE_LINK without a document context without navigating", () => {
    expect(
      handleLinkMessage({ type: MessageType.OPEN_FILE_LINK, path: "./x.md" }),
    ).toBe(true);
    expect(linkNavigation.openFileLinkTarget).not.toHaveBeenCalled();
  });

  it("ignores unrelated or malformed messages", () => {
    expect(handleLinkMessage({ type: "other" })).toBe(false);
    expect(handleLinkMessage(undefined)).toBe(false);
    expect(linkNavigation.openExternalLinkUrl).not.toHaveBeenCalled();
    expect(linkNavigation.openFileLinkTarget).not.toHaveBeenCalled();
  });
});

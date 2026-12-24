import { plugin } from "../../../editor/handlers/tableNamingHandler";
import { MessageType } from "../../../shared/messageTypes";
import type { MessageRouter } from "../../../editor/messageRouter";
import { generateOnce } from "../../../features/llm/oneShotLlm";
import { getExtensionConfig } from "../../../config/extensionConfig";
import {
  buildTestContext,
  makeRouter,
} from "../../helpers/testProviderContext";

jest.mock("../../../features/llm/oneShotLlm", () => ({
  generateOnce: jest.fn(),
}));
jest.mock("../../../config/extensionConfig", () => ({
  getExtensionConfig: jest.fn(),
}));

const generateOnceMock = generateOnce as jest.Mock;
const getConfigMock = getExtensionConfig as jest.Mock;

const HEADER_TABLE =
  "<table><tr><th>Name</th><th>Role</th><th>Team</th></tr></table>";

function setup(useAi: boolean, aiConnection = "ideAgent") {
  getConfigMock.mockReturnValue({
    pasteAiNameExtractedTables: useAi,
    aiConnection,
  });
  const router = makeRouter();
  plugin.register(router as unknown as MessageRouter, {} as never);
  return { router, ctx: buildTestContext() };
}

async function request(
  useAi: boolean,
  snippets: unknown,
  aiConnection?: string,
): Promise<{ names: Array<string | null> }> {
  const { router, ctx } = setup(useAi, aiConnection);
  await router.dispatch(
    MessageType.REQUEST_TABLE_NAMES,
    { type: MessageType.REQUEST_TABLE_NAMES, tableHtmlSnippets: snippets },
    ctx,
  );
  expect(ctx.postMessage).toHaveBeenCalledTimes(1);
  const sent = ctx.sent[0] as { type: string; names: Array<string | null> };
  expect(sent.type).toBe(MessageType.TABLE_NAMES_RESULT);
  return sent;
}

beforeEach(() => {
  generateOnceMock.mockReset();
  getConfigMock.mockReset();
});

describe("tableNamingHandler — REQUEST_TABLE_NAMES", () => {
  it("registers a handler for REQUEST_TABLE_NAMES", () => {
    const { router } = setup(false);
    expect(router.handlers.has(MessageType.REQUEST_TABLE_NAMES)).toBe(true);
  });

  it("returns an empty names array when snippets are missing or empty", async () => {
    expect((await request(false, undefined)).names).toEqual([]);
    expect((await request(false, [])).names).toEqual([]);
    expect((await request(false, "not-an-array")).names).toEqual([]);
    expect(generateOnceMock).not.toHaveBeenCalled();
  });

  it("uses the header heuristic and skips the LLM when AI naming is off", async () => {
    const { names } = await request(false, [HEADER_TABLE]);

    expect(names).toEqual(["Name / Role / Team"]);
    expect(generateOnceMock).not.toHaveBeenCalled();
  });

  it("skips the LLM and uses the heuristic while Provider = Disabled (ADR 0016)", async () => {
    const { names } = await request(true, [HEADER_TABLE], "disabled");

    expect(names).toEqual(["Name / Role / Team"]);
    expect(generateOnceMock).not.toHaveBeenCalled();
  });

  it("uses the first non-empty cell when the first row has no <th> cells", async () => {
    const html = "<table><tr><td> </td><td>Alpha  beta</td></tr></table>";

    const { names } = await request(false, [html]);

    expect(names).toEqual(["Alpha beta"]);
  });

  it("returns null for an empty table, a table without rows, and non-table HTML", async () => {
    const { names } = await request(false, [
      "<table><tr><td></td></tr></table>",
      "<table></table>",
      "<p>no table here</p>",
    ]);

    expect(names).toEqual([null, null, null]);
  });

  it("truncates heuristic names to 60 characters", async () => {
    const long = "x".repeat(100);

    const { names } = await request(false, [
      `<table><tr><td>${long}</td></tr></table>`,
    ]);

    expect(names[0]).toBe("x".repeat(60));
  });

  it("prefers the LLM title, strips trailing punctuation and sends the table HTML", async () => {
    generateOnceMock.mockResolvedValue("  Team Roster Overview.!  ");

    const { names } = await request(true, [HEADER_TABLE]);

    expect(names).toEqual(["Team Roster Overview"]);
    expect(generateOnceMock).toHaveBeenCalledWith(
      expect.arrayContaining([{ role: "user", content: HEADER_TABLE }]),
      { timeoutMs: 8000 },
    );
  });

  it("truncates LLM titles to 60 characters", async () => {
    generateOnceMock.mockResolvedValue("y".repeat(100));

    const { names } = await request(true, [HEADER_TABLE]);

    expect(names[0]).toBe("y".repeat(60));
  });

  it("falls back to the heuristic when the LLM returns nothing or only punctuation", async () => {
    generateOnceMock
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce("...")
      .mockResolvedValueOnce("");

    const { names } = await request(true, [
      HEADER_TABLE,
      HEADER_TABLE,
      HEADER_TABLE,
    ]);

    expect(names).toEqual([
      "Name / Role / Team",
      "Name / Role / Team",
      "Name / Role / Team",
    ]);
  });

  it("keeps one name per snippet, in order, mixing LLM and heuristic results", async () => {
    generateOnceMock.mockImplementation(
      async (msgs: Array<{ role: string; content: string }>) =>
        msgs[1].content.includes("Alpha") ? "AI Alpha" : null,
    );

    const { names } = await request(true, [
      "<table><tr><th>Alpha</th></tr></table>",
      "<table><tr><th>Beta</th></tr></table>",
      "<p>nothing</p>",
    ]);

    expect(names).toEqual(["AI Alpha", "Beta", null]);
  });
});

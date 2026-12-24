import {
  GhError,
  classifyGhFailure,
  createGhClient,
  type GhRunner,
} from "../../services/githubCli";

const ok = (stdout: string) => ({
  code: 0,
  stdout,
  stderr: "",
  timedOut: false,
});
const fail = (stderr: string, code = 1) => ({
  code,
  stdout: "",
  stderr,
  timedOut: false,
});

describe("classifyGhFailure", () => {
  it.each([
    [
      "To get started with GitHub CLI, please run:  gh auth login",
      "signed-out",
    ],
    ["HTTP 401: Bad credentials", "signed-out"],
    ["gh: Not Found (HTTP 404)", "no-access"],
    ["HTTP 403: Resource not accessible by integration", "no-access"],
    ["dial tcp: lookup ghe.example.com: no such host", "offline"],
    ['Post "https://x/graphql": net/http: TLS handshake timeout', "offline"],
    ["something else", "failed"],
  ])("%s → %s", (stderr, kind) => {
    expect(classifyGhFailure(stderr, false)).toBe(kind);
  });

  it("treats a timeout as offline", () => {
    expect(classifyGhFailure("", true)).toBe("offline");
  });
});

describe("createGhClient", () => {
  it("calls gh api with the host and parses JSON", async () => {
    const calls: Array<{ args: string[]; stdin?: string }> = [];
    const run: GhRunner = async (args, stdin) => {
      calls.push({ args, stdin });
      return ok('{"default_branch":"main"}');
    };
    const gh = createGhClient("ghe.example.com", run);
    await expect(gh.rest("repos/o/r")).resolves.toEqual({
      default_branch: "main",
    });
    expect(calls[0].args).toEqual([
      "api",
      "--hostname",
      "ghe.example.com",
      "repos/o/r",
    ]);
  });

  it("sends GraphQL on stdin and returns data", async () => {
    let body = "";
    const run: GhRunner = async (args, stdin) => {
      expect(args).toEqual([
        "api",
        "graphql",
        "--hostname",
        "h",
        "--input",
        "-",
      ]);
      body = stdin ?? "";
      return ok('{"data":{"repository":{"a":{"text":"x"}}}}');
    };
    const gh = createGhClient("h", run);
    await expect(gh.graphql("query{x}")).resolves.toEqual({
      repository: { a: { text: "x" } },
    });
    expect(JSON.parse(body)).toEqual({ query: "query{x}" });
  });

  it("turns GraphQL NOT_FOUND errors into no-access", async () => {
    const run: GhRunner = async () =>
      ok(
        '{"data":{"repository":null},"errors":[{"type":"NOT_FOUND","message":"Could not resolve"}]}',
      );
    await expect(createGhClient("h", run).graphql("q")).rejects.toMatchObject({
      kind: "no-access",
    });
  });

  it("throws a classified GhError on failure", async () => {
    const run: GhRunner = async () => fail("HTTP 404: Not Found");
    const err = await createGhClient("h", run)
      .rest("x")
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(GhError);
    expect((err as GhError).kind).toBe("no-access");
  });

  it("reports not-installed when gh can't be launched", async () => {
    const run: GhRunner = async () => {
      throw new Error("Failed to launch gh: spawn gh ENOENT");
    };
    await expect(createGhClient("h", run).rest("x")).rejects.toMatchObject({
      kind: "not-installed",
    });
  });

  it("reports failed for output that isn't JSON", async () => {
    const run: GhRunner = async () => ok("<html>");
    await expect(createGhClient("h", run).rest("x")).rejects.toMatchObject({
      kind: "failed",
    });
  });
});

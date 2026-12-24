/**
 * githubCli.ts — a small `gh api` client for GitHub (spec 157).
 *
 * Flow already depends on the GitHub CLI signed in to GitHub (update check),
 * so reading skill repos needs no token handling here. REST calls pass the endpoint as an argument; GraphQL sends
 * the request body on stdin (`--input -`), which keeps long batched queries
 * off the Windows command line. Failures are classified so the UI can say
 * what to do: install gh, sign in, request access, or retry when online.
 */

import { captureStdout, type CapturedStdout } from "./uvRuntime";
import { resolveGhPath } from "./updateChecker";

export type GhErrorKind =
  "not-installed" | "signed-out" | "no-access" | "offline" | "failed";

export class GhError extends Error {
  constructor(
    readonly kind: GhErrorKind,
    message: string,
  ) {
    super(message);
    this.name = "GhError";
  }
}

/** Runs `gh` with the given arguments; injected in tests. */
export type GhRunner = (
  args: string[],
  stdin?: string,
) => Promise<CapturedStdout>;

const GH_TIMEOUT_MS = 30_000;

export function defaultGhRunner(onLog?: (line: string) => void): GhRunner {
  return (args, stdin) =>
    captureStdout(resolveGhPath(), args, {
      onLog,
      stdin,
      timeoutMs: GH_TIMEOUT_MS,
      env: { GH_PROMPT_DISABLED: "1", NO_COLOR: "1" },
    });
}

/** What a failed `gh` run means for the user. */
export function classifyGhFailure(
  stderr: string,
  timedOut: boolean,
): GhErrorKind {
  if (timedOut) return "offline";
  const s = stderr.toLowerCase();
  if (
    s.includes("gh auth login") ||
    s.includes("http 401") ||
    s.includes("bad credentials") ||
    s.includes("not logged in")
  ) {
    return "signed-out";
  }
  if (
    s.includes("http 404") ||
    s.includes("http 403") ||
    s.includes("not found") ||
    s.includes("not accessible")
  ) {
    return "no-access";
  }
  if (
    s.includes("no such host") ||
    s.includes("dial tcp") ||
    s.includes("could not resolve") ||
    s.includes("timeout") ||
    s.includes("connection refused") ||
    s.includes("network is unreachable")
  ) {
    return "offline";
  }
  return "failed";
}

export interface GhClient {
  readonly host: string;
  rest<T>(endpoint: string): Promise<T>;
  graphql<T>(query: string): Promise<T>;
}

interface GraphqlResponse<T> {
  data?: T;
  errors?: Array<{ type?: string; message?: string }>;
}

export function createGhClient(host: string, run: GhRunner): GhClient {
  const exec = async (args: string[], stdin?: string): Promise<unknown> => {
    let result: CapturedStdout;
    try {
      result = await run(args, stdin);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      throw new GhError("not-installed", message);
    }
    if (result.code !== 0 || result.timedOut) {
      const kind = classifyGhFailure(result.stderr, result.timedOut);
      throw new GhError(
        kind,
        result.stderr.trim().slice(-300) ||
          `gh exited with code ${result.code}`,
      );
    }
    try {
      return JSON.parse(result.stdout) as unknown;
    } catch {
      throw new GhError("failed", "gh returned output that isn't JSON");
    }
  };

  return {
    host,
    async rest<T>(endpoint: string): Promise<T> {
      return (await exec(["api", "--hostname", host, endpoint])) as T;
    },
    async graphql<T>(query: string): Promise<T> {
      const response = (await exec(
        ["api", "graphql", "--hostname", host, "--input", "-"],
        JSON.stringify({ query }),
      )) as GraphqlResponse<T>;
      if (response.errors?.length) {
        const notFound = response.errors.some(
          (e) => e.type === "NOT_FOUND" || e.type === "FORBIDDEN",
        );
        throw new GhError(
          notFound ? "no-access" : "failed",
          response.errors[0].message ?? "GraphQL error",
        );
      }
      if (response.data === undefined)
        throw new GhError("failed", "GraphQL returned no data");
      return response.data;
    },
  };
}

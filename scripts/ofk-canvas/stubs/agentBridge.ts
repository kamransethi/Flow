// Replaces useV2AgentBridge.ts's fetch transport (127.0.0.1:43119) with the host's postMessage relay (spec 174 D8).
// Ops still run through runLiveAgentOp, so each is one undo step on the live document.
import { useEffect, useRef, useState } from "react";
import { runLiveAgentOp } from "@/agent/liveOp";
import { agentName } from "@/agent/agentName";
import { THREAD_WRITE_OPS } from "@/agent/ops/surface";
import { isBridgeRequest } from "@/agent/bridge/protocol";
import {
  agentCommented,
  agentDid,
} from "@/opencanvas/presentation/v2/useV2AgentBridge?ofk-original";
import { onHostMessage, postToHost } from "../adapter/host";

export * from "@/opencanvas/presentation/v2/useV2AgentBridge?ofk-original";

const READS = new Set([
  "get_document",
  "list_threads",
  "get_diagram",
  "list_diagrams",
  "list_pages",
  "screenshot",
  "export",
  "get_syntax",
  "search_icons",
  "find_icons_for",
  "fit_view",
]);

interface Options {
  document?: LiveDocument;
  pageId?: string;
  revision: number;
  undoTopId?: string | null;
  onActivity: (message: string) => void;
}
interface LiveDocument {
  id: string;
  name: string;
  pages: {
    id: string;
    name: string;
    nodes: unknown[];
    connectors: unknown[];
  }[];
}
interface Request {
  id: string;
  op: string;
  input: unknown;
  pageId?: string;
  client?: unknown;
}

export function useV2AgentBridge(options: Options): unknown {
  const [agents, setAgents] = useState<readonly string[]>([]);
  const [activity, setActivity] = useState<{
    agent: string;
    doing: string | null;
    change: { label: string; id: string } | null;
  } | null>(null);
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const lastHello = useRef("");
  const queue = useRef<Promise<void>>(Promise.resolve());

  const hello = (): void => {
    const { document, pageId, revision } = optionsRef.current;
    if (!document) return;
    lastHello.current = JSON.stringify({ documentId: document.id, revision });
    postToHost({
      type: "OFK_CANVAS_AGENT_HELLO",
      document: {
        documentId: document.id,
        name: document.name,
        revision,
        pageId: pageId ?? document.pages[0]?.id ?? "",
        pages: document.pages.map((page) => ({
          pageId: page.id,
          name: page.name,
          nodes: page.nodes.length,
          connectors: page.connectors.length,
        })),
        app: "openflowkit-editor",
      },
    });
  };

  const run = async (request: Request): Promise<void> => {
    const agent = agentName(request.client);
    setAgents((seen) =>
      seen[0] === agent
        ? seen
        : [agent, ...seen.filter((name) => name !== agent)].slice(0, 4),
    );
    setActivity((last) => ({
      agent,
      doing: READS.has(request.op)
        ? "reading the canvas"
        : THREAD_WRITE_OPS.has(request.op)
          ? "commenting"
          : "drawing",
      change: last?.change ?? null,
    }));
    let result: { id: string; ok: boolean; output?: unknown; error?: string };
    try {
      const ran = await runLiveAgentOp(
        () => optionsRef.current,
        request.op,
        request.input,
        request.pageId,
        undefined,
        request.client,
      );
      const { command, output } = ran;
      const did = command
        ? agentDid(request.op, request.input, command.label)
        : agentCommented(request.op, ran);
      setActivity((last) => ({
        agent,
        doing: null,
        change:
          command && did
            ? { label: did, id: command.id }
            : (last?.change ?? null),
      }));
      optionsRef.current.onActivity(
        did ? `${agent} ${did}.` : `${agent} ran ${request.op}.`,
      );
      result = { id: request.id, ok: true, output };
    } catch (error) {
      setActivity((last) => last && { ...last, doing: null });
      result = {
        id: request.id,
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }
    postToHost({ type: "OFK_CANVAS_AGENT_RESULT", result });
  };

  useEffect(() => {
    hello();
    const off = onHostMessage((message) => {
      if (
        message.type !== "OFK_CANVAS_AGENT_REQUEST" ||
        !isBridgeRequest(message.request)
      )
        return;
      const request = message.request;
      queue.current = queue.current.then(() => run(request));
    });
    return off;
  }, []);

  const identity = JSON.stringify({
    documentId: options.document?.id ?? null,
    revision: options.revision,
  });
  useEffect(() => {
    if (options.document && lastHello.current !== identity) hello();
  }, [identity]);

  const change =
    activity?.change && activity.change.id === (options.undoTopId ?? null)
      ? activity.change.label
      : null;
  const shown =
    activity && (activity.doing || change)
      ? { agent: activity.agent, doing: activity.doing, change }
      : null;
  return {
    status: "connected",
    detail: "",
    activity: shown,
    agents,
    claim: () => undefined,
  };
}

/**
 * One dispatcher for the shared OPEN_EXTERNAL_LINK / OPEN_FILE_LINK messages
 * (spec 196): panel dispatchers, file editors and block panels route through
 * this instead of repeating the if-chain.
 */
import { MessageType } from "../../shared/messageTypes";
import { openExternalLinkUrl, openFileLinkTarget } from "./linkNavigation";
import type { LinkDocument } from "./pathUtils";

/** True when the message was a shared link message (handled or ignored). */
export function handleLinkMessage(
  message: unknown,
  document?: LinkDocument,
): boolean {
  const msg = message as
    { type?: unknown; url?: unknown; path?: unknown } | undefined;
  if (!msg || typeof msg.type !== "string") return false;
  if (msg.type === MessageType.OPEN_EXTERNAL_LINK) {
    void openExternalLinkUrl(String(msg.url ?? ""));
    return true;
  }
  if (msg.type === MessageType.OPEN_FILE_LINK) {
    if (document) void openFileLinkTarget(String(msg.path ?? ""), document);
    return true;
  }
  return false;
}

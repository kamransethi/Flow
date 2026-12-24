/**
 * Flow element links stored in BPMN extension elements.
 *
 * One <flow:link href="…"/> child is kept per element inside its
 * bpmn:extensionElements; documentation and other extension values survive.
 */
import { MessageType } from "../../shared/messageTypes";

export const FLOW_BPMN_NAMESPACE = "http://flow.local/schema/bpmn/1.0";

export const flowLinkDescriptor = {
  name: "Flow links",
  uri: FLOW_BPMN_NAMESPACE,
  prefix: "flow",
  xml: { tagAlias: "lowerCase" },
  types: [
    {
      name: "Link",
      superClass: ["Element"],
      properties: [{ name: "href", isAttr: true, type: "String" }],
    },
  ],
};

export interface BpmnModdleElementLike {
  $type?: string;
  href?: string;
  values?: BpmnModdleElementLike[];
  [key: string]: unknown;
}

export interface BpmnBusinessObjectLike {
  $type?: string;
  extensionElements?: BpmnModdleElementLike;
  $instanceOf?: (type: string) => boolean;
  [key: string]: unknown;
}

export interface BpmnElementLike {
  id: string;
  type?: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  waypoints?: unknown[];
  host?: unknown;
  labelTarget?: BpmnElementLike;
  parent?: BpmnElementLike;
  children?: BpmnElementLike[];
  collapsed?: boolean;
  businessObject?: BpmnBusinessObjectLike;
  di?: BpmnModdleElementLike;
}

export interface LinkModelingLike {
  updateProperties(
    element: BpmnElementLike,
    properties: Record<string, unknown>,
  ): void;
  updateModdleProperties(
    element: BpmnElementLike,
    moddleElement: BpmnModdleElementLike,
    properties: Record<string, unknown>,
  ): void;
}

export interface BpmnModdleLike {
  create(type: string, attrs?: Record<string, unknown>): BpmnModdleElementLike;
}

function readProp(obj: unknown, name: string): unknown {
  if (!obj || typeof obj !== "object") return undefined;
  const record = obj as Record<string, unknown>;
  if (typeof record.get === "function") {
    const getter = record.get as (key: string) => unknown;
    const value = getter.call(obj, name);
    if (value !== undefined) return value;
  }
  return record[name];
}

function extensionValues(element: BpmnElementLike): BpmnModdleElementLike[] {
  const bo = element.businessObject;
  const ext = readProp(bo, "extensionElements");
  const values = readProp(ext, "values");
  return Array.isArray(values) ? (values as BpmnModdleElementLike[]) : [];
}

function isFlowLink(value: BpmnModdleElementLike): boolean {
  if (readProp(value, "$type") === "flow:Link") return true;
  const instanceOf = (value as { $instanceOf?: (t: string) => boolean })
    .$instanceOf;
  return (
    typeof instanceOf === "function" && instanceOf.call(value, "flow:Link")
  );
}

export function getElementLink(element: BpmnElementLike): string {
  const link = extensionValues(element).find(isFlowLink);
  if (!link) return "";
  const href = readProp(link, "href");
  return typeof href === "string" ? href : "";
}

export type LinkValidation =
  { ok: true; href: string } | { ok: false; error: string };

/** Empty input means "remove link" and is valid. */
export function validateLinkHref(raw: string): LinkValidation {
  const href = raw.trim();
  if (!href) return { ok: true, href: "" };
  if (/^https?:\/\//i.test(href)) {
    return /^https?:\/\/[^\s]+$/i.test(href)
      ? { ok: true, href }
      : { ok: false, error: "Enter a complete http:// or https:// URL" };
  }
  if (/^mailto:/i.test(href)) {
    return href.length > "mailto:".length
      ? { ok: true, href }
      : { ok: false, error: "Enter an email address after mailto:" };
  }
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(href)) {
    return {
      ok: false,
      error: "Use http://, https://, mailto:, or a workspace path",
    };
  }
  const pathPart = href.split("#")[0];
  if (!pathPart) {
    return { ok: false, error: "Enter a URL or workspace path" };
  }
  return { ok: true, href };
}

export function isExternalLink(href: string): boolean {
  return /^(https?:\/\/|mailto:)/i.test(href);
}

/** Open an element link through the host, external URL or workspace path. */
export function postElementLink(
  post: (message: unknown) => void,
  href: string,
): void {
  if (isExternalLink(href)) {
    post({ type: MessageType.OPEN_EXTERNAL_LINK, url: href });
  } else {
    post({ type: MessageType.OPEN_FILE_LINK, path: href });
  }
}

/**
 * Add, replace or remove the single Flow link on an element through bpmn-js
 * modeling commands so undo/redo and document dirty reporting stay intact.
 */
export function setElementLink(
  modeling: LinkModelingLike,
  moddle: BpmnModdleLike,
  element: BpmnElementLike,
  href: string,
): void {
  const bo = element.businessObject;
  if (!bo) return;
  const ext = readProp(bo, "extensionElements") as
    BpmnModdleElementLike | undefined;
  const values = extensionValues(element);
  const existing = values.find(isFlowLink);
  const others = values.filter((value) => !isFlowLink(value));

  if (href) {
    if (existing) {
      modeling.updateModdleProperties(element, existing, { href });
      return;
    }
    const link = moddle.create("flow:Link", { href });
    if (ext) {
      modeling.updateModdleProperties(element, ext, {
        values: [...values, link],
      });
    } else {
      modeling.updateProperties(element, {
        extensionElements: moddle.create("bpmn:ExtensionElements", {
          values: [link],
        }),
      });
    }
    return;
  }

  if (!existing) return;
  if (others.length === 0) {
    modeling.updateProperties(element, { extensionElements: undefined });
  } else if (ext) {
    modeling.updateModdleProperties(element, ext, { values: others });
  }
}

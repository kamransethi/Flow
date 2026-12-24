/** @jest-environment node */
import {
  FLOW_BPMN_NAMESPACE,
  flowLinkDescriptor,
  getElementLink,
  isExternalLink,
  setElementLink,
  validateLinkHref,
  type BpmnElementLike,
  type BpmnModdleElementLike,
  type BpmnModdleLike,
  type LinkModelingLike,
} from "../../../webview/bpmn-panel/bpmnLinks";

function elementWith(
  extensionElements?: BpmnModdleElementLike,
): BpmnElementLike {
  return {
    id: "Task_1",
    businessObject: {
      $type: "bpmn:Task",
      ...(extensionElements ? { extensionElements } : {}),
    },
  };
}

function makeModeling(): jest.Mocked<LinkModelingLike> {
  return {
    updateProperties: jest.fn(),
    updateModdleProperties: jest.fn(),
  };
}

function makeModdle(): BpmnModdleLike & { create: jest.Mock } {
  return {
    create: jest.fn((type: string, attrs?: Record<string, unknown>) => ({
      $type: type,
      ...(attrs ?? {}),
    })),
  };
}

describe("bpmn link descriptor", () => {
  it("declares the Flow namespace and Link type", () => {
    expect(flowLinkDescriptor.uri).toBe(FLOW_BPMN_NAMESPACE);
    expect(flowLinkDescriptor.prefix).toBe("flow");
    expect(flowLinkDescriptor.xml.tagAlias).toBe("lowerCase");
    expect(flowLinkDescriptor.types[0]).toMatchObject({
      name: "Link",
      properties: [{ name: "href", isAttr: true, type: "String" }],
    });
  });

  it("validates URLs, mailto, workspace paths and empty removal", () => {
    expect(validateLinkHref("")).toEqual({ ok: true, href: "" });
    expect(validateLinkHref(" https://example.com/a#b ")).toEqual({
      ok: true,
      href: "https://example.com/a#b",
    });
    expect(validateLinkHref("http://example.com")).toEqual({
      ok: true,
      href: "http://example.com",
    });
    expect(validateLinkHref("mailto:owner@example.com")).toEqual({
      ok: true,
      href: "mailto:owner@example.com",
    });
    expect(validateLinkHref("notes/process.md#step")).toEqual({
      ok: true,
      href: "notes/process.md#step",
    });
  });

  it.each([
    ["javascript:alert(1)"],
    ["file:///etc/passwd"],
    ["data:text/html,hi"],
    ["https://"],
    ["mailto:"],
    ["#only-anchor"],
  ])("rejects unsafe or incomplete target %s", (raw) => {
    const result = validateLinkHref(raw);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.length).toBeGreaterThan(0);
  });

  it("distinguishes external targets from workspace files", () => {
    expect(isExternalLink("https://example.com")).toBe(true);
    expect(isExternalLink("http://example.com")).toBe(true);
    expect(isExternalLink("mailto:owner@example.com")).toBe(true);
    expect(isExternalLink("notes/process.md")).toBe(false);
  });
});

describe("reading and writing Flow links", () => {
  it("reads one flow:Link value from extension elements", () => {
    const element = elementWith({
      values: [
        { $type: "bpmn:Documentation", text: "keep" },
        { $type: "flow:Link", href: "https://example.com/review" },
      ],
    });
    expect(getElementLink(element)).toBe("https://example.com/review");
  });

  it("returns an empty string without an element or extension", () => {
    expect(getElementLink({ id: "x" })).toBe("");
    expect(getElementLink(elementWith({ values: [] }))).toBe("");
    expect(
      getElementLink(
        elementWith({
          values: [
            {
              $type: "flow:Link",
              href: 42,
            } as unknown as BpmnModdleElementLike,
          ],
        }),
      ),
    ).toBe("");
  });

  it("adds a link when no extension elements exist", () => {
    const modeling = makeModeling();
    const moddle = makeModdle();
    setElementLink(modeling, moddle, elementWith(), "https://example.com");

    expect(moddle.create).toHaveBeenCalledWith("flow:Link", {
      href: "https://example.com",
    });
    expect(moddle.create).toHaveBeenCalledWith("bpmn:ExtensionElements", {
      values: [expect.objectContaining({ $type: "flow:Link" })],
    });
    expect(modeling.updateProperties).toHaveBeenCalledWith(
      expect.objectContaining({ id: "Task_1" }),
      {
        extensionElements: expect.objectContaining({
          $type: "bpmn:ExtensionElements",
        }),
      },
    );
    expect(modeling.updateModdleProperties).not.toHaveBeenCalled();
  });

  it("adds a link to existing extension elements without dropping others", () => {
    const modeling = makeModeling();
    const moddle = makeModdle();
    const other = { $type: "bpmn:Documentation", text: "keep" };
    const ext: BpmnModdleElementLike = { values: [other] };
    setElementLink(modeling, moddle, elementWith(ext), "notes/a.md");

    expect(modeling.updateModdleProperties).toHaveBeenCalledWith(
      expect.objectContaining({ id: "Task_1" }),
      ext,
      {
        values: [
          other,
          expect.objectContaining({
            $type: "flow:Link",
            href: "notes/a.md",
          }),
        ],
      },
    );
    expect(modeling.updateProperties).not.toHaveBeenCalled();
  });

  it("replaces an existing link href", () => {
    const modeling = makeModeling();
    const existing = { $type: "flow:Link", href: "https://old.example" };
    const ext = { values: [existing] };
    setElementLink(
      modeling,
      makeModdle(),
      elementWith(ext),
      "https://new.example",
    );

    expect(modeling.updateModdleProperties).toHaveBeenCalledWith(
      expect.objectContaining({ id: "Task_1" }),
      existing,
      { href: "https://new.example" },
    );
    expect(modeling.updateProperties).not.toHaveBeenCalled();
  });

  it("removes the link and keeps other extension values", () => {
    const modeling = makeModeling();
    const other = { $type: "bpmn:Documentation", text: "keep" };
    const ext = {
      values: [other, { $type: "flow:Link", href: "notes/a.md" }],
    };
    setElementLink(modeling, makeModdle(), elementWith(ext), "");

    expect(modeling.updateModdleProperties).toHaveBeenCalledWith(
      expect.objectContaining({ id: "Task_1" }),
      ext,
      { values: [other] },
    );
  });

  it("removes extension elements when the link was the only value", () => {
    const modeling = makeModeling();
    const ext = { values: [{ $type: "flow:Link", href: "notes/a.md" }] };
    setElementLink(modeling, makeModdle(), elementWith(ext), "");

    expect(modeling.updateProperties).toHaveBeenCalledWith(
      expect.objectContaining({ id: "Task_1" }),
      { extensionElements: undefined },
    );
  });

  it("does nothing when removing a missing link or no business object exists", () => {
    const modeling = makeModeling();
    setElementLink(modeling, makeModdle(), elementWith({ values: [] }), "");
    setElementLink(modeling, makeModdle(), { id: "NoBo" }, "https://x.test");
    expect(modeling.updateProperties).not.toHaveBeenCalled();
    expect(modeling.updateModdleProperties).not.toHaveBeenCalled();
  });
});

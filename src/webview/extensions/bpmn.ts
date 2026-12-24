// BPMN fenced-block helpers. A ```bpmn fence is a LinkedContentNode with
// format "bpmn" rendered by contentRenderers/bpmnRenderer.ts (the shared
// embed card); this module only holds the stub and the cached-preview
// comment codec it uses.

// ── Preview comment helpers ───────────────────────────────────────────────────
// SVG is base64-encoded so it never contains `-->` which would break the comment.

export const BPMN_STUB = `<?xml version="1.0" encoding="UTF-8"?>
<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:bpmndi="http://www.omg.org/spec/BPMN/20100524/DI" xmlns:dc="http://www.omg.org/spec/DD/20100524/DC" id="Definitions_1" targetNamespace="http://bpmn.io/schema/bpmn">
  <bpmn:process id="Process_1" isExecutable="false">
    <bpmn:startEvent id="StartEvent_1"/>
  </bpmn:process>
  <bpmndi:BPMNDiagram id="BPMNDiagram_1">
    <bpmndi:BPMNPlane id="BPMNPlane_1" bpmnElement="Process_1">
      <bpmndi:BPMNShape id="StartEvent_1_di" bpmnElement="StartEvent_1">
        <dc:Bounds x="179" y="159" width="36" height="36"/>
      </bpmndi:BPMNShape>
    </bpmndi:BPMNPlane>
  </bpmndi:BPMNDiagram>
</bpmn:definitions>`;

const PREVIEW_COMMENT_RE = /\n<!-- flow-preview: ([A-Za-z0-9+/=]+) -->$/;

export function stripFlowPreview(content: string): string {
  return content.replace(PREVIEW_COMMENT_RE, "").trimEnd();
}

function toBase64Utf8(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function fromBase64Utf8(b64: string): string {
  const binary = atob(b64);
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

export function extractFlowPreview(content: string): string | null {
  const m = content.match(PREVIEW_COMMENT_RE);
  if (!m) return null;
  try {
    return fromBase64Utf8(m[1]);
  } catch {
    return null;
  }
}

export function appendFlowPreview(xml: string, svg: string): string {
  const b64 = toBase64Utf8(svg);
  return `${stripFlowPreview(xml)}\n<!-- flow-preview: ${b64} -->`;
}

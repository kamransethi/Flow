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

export {
  stripFlowPreview,
  extractFlowPreview,
  appendFlowPreview,
} from "../../shared/flowPreview";

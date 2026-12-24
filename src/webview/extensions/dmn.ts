// DMN fenced-block helpers. A ```dmn fence is a LinkedContentNode with format
// "dmn" rendered by contentRenderers/dmnRenderer.ts (the shared embed card);
// this module holds the stub and the DMN 1.3 seed used for empty files.
// The cached-preview comment codec is shared with BPMN in ./bpmn.

export const DMN_STUB = `<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="https://www.omg.org/spec/DMN/20191111/MODEL/" xmlns:dmndi="https://www.omg.org/spec/DMN/20191111/DMNDI/" xmlns:dc="http://www.omg.org/spec/DMN/20180521/DC/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" id="Definitions_1" name="DRD" namespace="http://camunda.org/schema/1.0/dmn">
  <decision id="Decision_1" name="Decision 1">
    <decisionTable id="DecisionTable_1">
      <input id="Input_1" label="Input">
        <inputExpression id="InputExpression_1" typeRef="string">
          <text></text>
        </inputExpression>
      </input>
      <output id="Output_1" label="Output" name="output" typeRef="string" />
      <rule id="DecisionRule_1">
        <inputEntry id="UnaryTests_1">
          <text></text>
        </inputEntry>
        <outputEntry id="LiteralExpression_1">
          <text>"result"</text>
        </outputEntry>
        <description id="Description_1">Rule</description>
      </rule>
    </decisionTable>
  </decision>
  <dmndi:DMNDI>
    <dmndi:DMNDiagram id="DMNDiagram_1">
      <dmndi:DMNShape id="DMNShape_1" dmnElementRef="Decision_1">
        <dc:Bounds x="160" y="80" width="180" height="80" />
        <dmndi:DMNLabel id="DMNLabel_1" />
      </dmndi:DMNShape>
    </dmndi:DMNDiagram>
  </dmndi:DMNDI>
</definitions>`;

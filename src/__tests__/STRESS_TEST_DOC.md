# Markdown Stress Test Fixture

This fixture exercises editor syntax, custom extensions, and serializer paths.

## 1. Core Marks and Text

Plain text with **Bold Text**, *Italic Text*, ***bold italic***, ~~Strikethrough~~, and `inline code`.

<mark>Highlight with nested **bold** and *italic*.</mark>

Text color marks:

- <span style="color: #1565c0">Blue text span</span>
- <span style="color: #c62828">Red text span</span>

Superscript and subscript style HTML are intentionally omitted here because
this roundtrip fixture is constrained to syntax currently guaranteed by the
headless test extension stack.

Custom links:

- [Normal link](https://example.com/docs)
- [Workspace relative file link](./README.md)

Wikilinks:

- [[Architecture]]
- [[Architecture|System Architecture Alias]]
- ![[Architecture]]

Hashtags in prose: #release #markdown #fidelity

## 2. Heading and TOC

```toc
level: 3
```

# H1

## H2

### H3

#### H4

##### H5

###### H6

## 3. Lists and Task Lists

Unordered list with nested formatting:

- Top-level item with **bold**
  - Nested item with *italic*
    - Deep item with `code`

Ordered list with explicit start value:
5. Starts at five
6. Next item with [link](https://example.com)
7. Third item with <mark>highlight</mark>

Task list:

- [x] Completed task
- [ ] Incomplete task
- [ ] Task with *italic*, **bold**, and `code`

## 4. Blockquotes and GitHub Alerts

> Standard blockquote
> with second line.

> [!NOTE]
> Note callout body.

> [!TIP]
> Tip callout body.

> [!IMPORTANT]
> Important callout body.

> [!WARNING]
> Warning callout body.

> [!CAUTION]
> Caution callout body.

## 5. Tables

GFM table with marks:


| Column A | Column B                    | Column C               |
| -------- | --------------------------- | ---------------------- |
| **Bold** | _Italic_                    | <mark>Highlight</mark> |
| `Code`   | [Link](https://example.com) | #tag                   |


GFM table with line breaks inside cell:


| Feature    | Details     | Status |
| ---------- | ----------- | ------ |
| Formatting | - Bold<br>- Italic<br>- Highlight | pass   |
| Lists      | - Ordered<br>- Unordered<br>- Tasks | pass   |


Raw table preservation equivalent:


| HTML Head 1 | HTML Head 2 |
| ----------- | ----------- |
| Cell A      | Cell B      |


## 6. Code Blocks

```typescript
export function add(a: number, b: number): number {
  return a + b;
}
```

```python
def greet(name: str) -> str:
    return f"hello, {name}"
```

```json
{
  "name": "stress-test",
  "enabled": true,
  "count": 3
}
```

## 7. Diagrams and Linked Content

Mermaid fenced block:

```mermaid
graph TD
  A[Start] --> B{Decision}
  B -- Yes --> C[Done]
  B -- No --> D[Retry]
  D --> B
```

Mermaid sequence block:

```mermaid
sequenceDiagram
  participant Editor
  participant Parser
  Editor->>Parser: Parse markdown
  Parser-->>Editor: Return tokens
```

BPMN fenced block:

```bpmn
<?xml version="1.0" encoding="UTF-8"?>
<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL" id="Defs_1" targetNamespace="http://bpmn.io/schema/bpmn">
  <bpmn:process id="Process_1" isExecutable="false">
    <bpmn:startEvent id="StartEvent_1" />
    <bpmn:endEvent id="EndEvent_1" />
  </bpmn:process>
</bpmn:definitions>
```

Linked content reference links (external mode):

- [Stress test BPMN link](./STRESS_TEST_DOC-bpmn-1.bpmn)
- [Stress test spreadsheet link](./STRESS_TEST_DOC-spreadsheet-1.ironcalc)
- [Stress test drawing link](./STRESS_TEST_DOC-drawing-1.excalidraw)

Spreadsheet fenced block:

```spreadsheet
path: ./STRESS_TEST_DOC-spreadsheet-1.csv
name: Sheet1
```

Drawing fenced block:

```drawing
{"type":"excalidraw","version":2,"source":"https://excalidraw.com","elements":[],"appState":{"gridSize":null},"files":{}}
```

Tracker filter fenced block:

```tracker-filter
title: Open Stories
query: project = TEST ORDER BY created DESC
columns: issueType, key, status, summary, assignee
maxResults: 3
lastRefreshed: 2026-08-22T12:00:00.000Z
---
| # | Type | Key | Status | Summary | Assignee |
| --- | --- | --- | --- | --- | --- |
| 1 | Story | TEST-1 | To Do | First item | Unassigned |
| 2 | Story | TEST-2 | In Progress | Second item | User A |
| 3 | Bug | TEST-3 | Done | Third item | User B |
```

## 8. Images

Standard markdown image:

![Icon](../../icon.png)

Image path with spaces:

![Space path image](<./images/diagram with spaces.png>)

Raw HTML image with dimensions:

<img src="../../icon.png" alt="Icon sized" width="96" height="96" />

Indented-image conversion case (should become images, not code):

    ![Indented One](../../icon.png)  
    ![Indented Two](<./images/diagram with spaces.png>)

## 9. HTML Preservation and Comments

Inline HTML element preservation: Press Cmd + S.

Block HTML (generic preservation):

<div data-test="generic-html-block">


HTML comments:

<!-- block html comment -->


Inline comment in paragraph  continues.

## 10. Footnotes and Math

Footnote usage in text.\[^stress-note\]

\[^stress-note\]: Footnote body for serializer coverage.

Inline math: $a^2 + b^2 = c^2$.

Block math:

$
\\int\_0^1 x^2 dx = \\frac{1}{3}
$

## 11. Blank-Line Placeholder Stress

Paragraph before intentional long blank gap.

Paragraph after four blank lines.
---
title: E2E Sample Document
category: architecture
tags: [demo, e2e, testing]
author: Flow
---

# Sample Document

This is a sample document used for E2E recording tests. It contains several
different content types so each feature can be demonstrated accurately.

See also [[related-notes]] for background context.

## Introduction

The quick brown fox jumps over the laazy dog. This sentnce contains intentionall
misspellings for spellcheck testing purposes. The editor will underline these
words in red to indicate spelling errors.

## Tables

| Name | Status | Priority |
|------|--------|----------|
| Alpha | Done | High |
| Beta | In Progress | Medium |
| Gamma | Todo | Low |
| Delta | Done | High |

Right-clicking any table cell shows options to add columns, move columns,
delete rows, and perform other table operations.

## Images

![Sample image](./sample-image.png)

Images can be resized by dragging the handles that appear on hover. Right-clicking
an image opens the Image AI menu with options to Explain, Describe, Extract Text,
Generate Alt Text, and run custom vision prompts.

## Code Block

```typescript
function hello(name: string): string {
  return `Hello, ${name}!`;
}
```

## GitHub Alerts

> [!NOTE]
> This is a note alert. Use it to highlight useful information.

> [!WARNING]
> This is a warning alert. Use it to flag potential issues.

> [!TIP]
> This is a tip alert. Use it to share best practices.

## Mermaid Chart

```mermaid
flowchart LR
    A[Start] --> B{Decision}
    B -->|Yes| C[Action]
    B -->|No| D[End]
    C --> D
```

```mermaid
sequenceDiagram
    participant A as Alice
    participant B as Bob
    A->>B: Hello Bob!
    B-->>A: Hi Alice!
```

## Wikilinks

See also [[related-notes]] for more context. You can also reference
[[architecture-overview]] and [[api-reference]] from this document.

Wikilinks are automatically resolved to documents in the workspace. Broken
wikilinks appear in red and can be fixed using the Link Health command.

## AI Test Content

The following paragraph is intentionally verbose and suitable for AI summarisation
and clarification. It can also be used to test the Refine selection commands.

The quarterly financial results demonstrated a significant uptick in enterprise
adoption rates, particularly within the financial services sector, where regulatory
compliance requirements have historically been a barrier to digital transformation
initiatives. The platform's ability to integrate seamlessly with existing legacy
infrastructure while providing modern API-first capabilities has positioned it
as a compelling solution for organisations seeking to modernise their document
management workflows without incurring the prohibitive costs associated with
full system replacements.

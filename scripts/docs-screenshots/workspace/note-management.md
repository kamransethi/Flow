---
title: Note management
status: In review
owner: Priya Raman
icon: ph:notebook
tags: notes, organization
---

# Note management: requirements

```toc
level: 2
```

> [!NOTE]
> This page is the source of truth for the Q4 release. Changes go through review in [[release-plan]].

## Goals

Cut the time to capture and file a new note from <mark>9 minutes to 3 minutes</mark> without losing a single link. The terms used here are defined in [[glossary]].

::: panels
| :check:<br>Faster<br>Target 3 minutes end to end | :shield:<br>Consistent<br>Every tag rule stays | :icon[ph:users-bold]:<br>Simpler<br>One capture form |
| --- | --- | --- |
:::

## Requirements

| ID | Requirement | Priority | Status |
| --- | --- | --- | --- |
| REQ-01 | Collect a title, summary and tags for each note | Must | <span style="color: #2E7D32">Agreed</span> |
| REQ-02 | Link related notes and flag broken links | Must | <span style="color: #E53935">Blocked</span> |
| REQ-03 | Let the author save a draft and return later | Should | Open |
| REQ-04 | Show a weekly summary of note changes | Could | Open |

## Process

```mermaid
flowchart LR
  A[Capture form] --> B{Tag check}
  B -->|Pass| C[Note filed]
  B -->|Review| D[Editor review]
  D --> C
```

## Acceptance criteria

- [x] An author can capture a note on mobile
- [x] Draft notes are kept for 30 days
- [ ] Search returns linked notes in under 2 seconds
- [ ] Editors can merge duplicate notes from one screen

<!-- TODO: confirm the 30 day draft retention with the team -->

## Notes

```ts
const retentionDays = 30;
```

Retention rules are still to be written: [[data-retention-policy]].

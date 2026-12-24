# Flow round-trip fixture

```toc
level: 3
```

## Heading 2

### Heading 3

#### Heading 4

##### Heading 5

###### Heading 6

A paragraph with **bold**, *italic*, ~~strike~~, `inline code`, <u>underline</u>, <mark>highlight</mark>, <kbd>Ctrl</kbd> and x<sup>2</sup>.

Links: [external](https://example.com), [spaced](<./docs/my setup.md>), [file link](./setup.md) and [Order process](diagrams/order.bpmn) inline.

Wikilinks: [[architecture]] and [[release-process|the release guide]], tags #release and #team/platform.

![[glossary]]

![[glossary|Glossary]]

![Settings](images/settings.png "Settings panel")

![Spaced](<images/my settings.png>)

Status: <span style="color: #15803D">done</span>

Entities: &copy; 2026 &amp; more &rarr;

- Bullet one
- Bullet two
  - Nested bullet

1. First
2. Second
   1. Nested ordered

- [x] Parent task
  - [ ] Nested task

  Continuation paragraph
- [ ] Next task

| Left | Center | Right |
| :--- | :----: | ----: |
| a    | b      | c     |

::: panels
| :check:<br>Option A<br>Ships this sprint | :warning:<br>Option B<br>Needs review |
| ----------------- | ------------ |
:::

> [!NOTE]
> A note.

> [!TIP]
> A tip.

> [!IMPORTANT]
> Important.

> [!WARNING]
> A warning.

> [!CAUTION]
> A caution.

> A plain blockquote.

```ts
const x = 1;
```

```
plain fence
```

```mermaid
graph TD
  A[Request] --> B[Review]
```

```spreadsheet
path: ./data/budget.xlsx
name: Budget
```

```drawing
{"type":"excalidraw","version":2,"elements":[]}
```

```bpmn
<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL" id="Definitions_1"/>
<!-- flow-preview: PHN2Zy8+ -->
```

[Login flow](diagrams/login.excalidraw)

[Order process](diagrams/order.bpmn)

<!-- TODO: confirm the rollout date -->

<details>
<summary>More</summary>

Hidden body.

</details>

Text with a footnote[^1].

[^1]: The note.

---

Last paragraph.

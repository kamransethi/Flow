# Note management diagrams

The platform at a glance. The full model lives in [system.ofk](system.ofk).

```ofk
%% ofk 1
flowchart right
  Author [blue] -> "Capture portal" [emerald] : writes
  "Capture portal" -> "Notes API" [emerald] : HTTPS
  "Notes API" -> "Link rules" [amber]
  "Notes API" -> Index [cylinder, red] : updates
  "Notes API" -> "Sync service" [blue] : publishes
```

## Capture steps

```mermaid
flowchart LR
  A[Note captured] --> B{Title present?}
  B -- No --> C[Request a title]
  C --> D[Title added]
  D --> B
  B -- Yes --> E{Duplicate check clear?}
  E -- No --> F[Editor review]
  F --> G{Merge approved?}
  G -- No --> H[Keep as draft]
  G -- Yes --> I[Merge links]
  E -- Yes --> I
  I --> J{Tags assigned?}
  J -- No --> K[Suggest tags]
  K --> L{Author accepts?}
  L -- No --> H
  L -- Yes --> M[Apply tags]
  J -- Yes --> M
  M --> N[Index note]
  N --> O[Link related notes]
  O --> P[Set visibility]
  P --> Q[Publish to workspace]
  Q --> R[Notify watchers]
  R --> S[Schedule weekly review]
  S --> T[Note live]
```

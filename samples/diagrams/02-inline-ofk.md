# Inline OpenFlowKit

A fenced OpenFlowKit diagram rendered in place by Flow.

```ofk
%% ofk 1
flowchart right
  Client [blue] -> "API Gateway" [emerald] : HTTPS
  "API Gateway" -> Queue [queue, amber]
  Queue -> Worker
  Worker -> Store [cylinder, red]
```

## Sequence

```ofk
%% ofk 1
sequence
participant User [actor]
participant API
User -> API : request
API --> User : response
```

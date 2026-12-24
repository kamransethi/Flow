# OFK test

## 1. Flowchart

```ofk
%% ofk 1
flowchart right
  Client [blue] -> "API Gateway" [emerald] : HTTPS
  "API Gateway" -> Queue [queue, amber]
  Queue -> Worker
  Worker -> Store [cylinder, red, bold]
```

## 2. Architecture with two views

```ofk
%% ofk 1
architecture
title: Shop
model {
  u = person "Customer" [icon: tabler/user]
  s = system "Shop" {
    api = container "API" [icon: aws/lambda, tech: Node]
    db = store "Orders" [icon: aws/dynamodb]
  }
  u -> s.api : HTTPS
  s.api -> s.db : reads and writes
}
views {
  view context of s
  view container of s
}
```

## 3. Broken on purpose

```ofk
%% ofk 1
flowchart right
  A -> B
  this line is not a statement ->
  B -> C
```

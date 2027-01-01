# Inline Graphviz DOT

A fenced Graphviz DOT diagram rendered in place by Flow through the `dot` CLI.

```dot
digraph G {
  rankdir=LR;
  node [shape=box];
  client [label="Client"];
  api [label="API Gateway"];
  db [label="Database", shape=cylinder];
  client -> api [label="HTTPS"];
  api -> db [label="query"];
}
```

> If the card shows a missing-CLI message, install Graphviz from
> <https://graphviz.org/download/> and choose **Check again**.

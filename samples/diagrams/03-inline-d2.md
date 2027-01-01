# Inline D2

A fenced D2 diagram rendered in place by Flow through the `d2` CLI.

```d2
direction: right
client: Client {
  shape: person
}
api: API Gateway
db: Database {
  shape: cylinder
}
client -> api: HTTPS
api -> db: query
```

> If the card shows a missing-CLI message, install D2 from
> <https://d2lang.com/tour/install> and choose **Check again**.

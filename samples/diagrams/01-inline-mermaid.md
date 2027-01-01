# Inline Mermaid

A fenced Mermaid diagram rendered in place by Flow.

```mermaid
flowchart LR
    subgraph Storefront
        cart[Add to cart] --> checkout[Checkout]
    end
    subgraph Operations
        validate{Stock & payment OK?}
        reserve[Reserve inventory]
        pick[Pick & pack]
        cancel[Cancel and notify]
        address{Address valid?}
        confirm[Confirm order]
    end
    subgraph Delivery
        carrier[Hand to carrier]
        shipped((Shipment on its way))
    end
    checkout --> validate
    validate -->|Yes| reserve --> pick --> address
    validate -->|No| cancel
    address -->|Yes| confirm --> carrier --> shipped
```

## Sequence diagram

```mermaid
sequenceDiagram
    participant Client
    participant Server
    participant Database
    Client->>Server: Request data
    Server->>Database: Query
    Database-->>Server: Results
    Server-->>Client: Response
```

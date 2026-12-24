# Architecture

Document upload and management — layered architecture.

```mermaid
flowchart TD
  USER([Authenticated user]) --> WEB["Presentation layer<br/>DocumentController · documents.html"]
  WEB --> SERVICE["Business layer<br/>DocumentService"]
  SERVICE --> DATA["Data layer<br/>JPA repositories"]
  SERVICE --> STORAGE["Storage abstraction<br/>FileStorageService"]
  DATA --> DB[(H2 metadata)]
  STORAGE --> FILES[(Protected file storage)]
  SERVICE --> NOTIFY["Existing integration<br/>notifications"]

  classDef actor fill:#8250df,stroke:#6639ba,color:#ffffff,stroke-width:2px
  classDef layer fill:#0969da,stroke:#0550ae,color:#ffffff,stroke-width:2px
  classDef boundary fill:#ddf4ff,stroke:#0969da,color:#0550ae,stroke-width:1.5px
  classDef datastore fill:#f6f8fa,stroke:#57606a,color:#24292f,stroke-width:1.5px
  classDef integration fill:#dafbe1,stroke:#1a7f37,color:#116329,stroke-width:1.5px

  class USER actor
  class WEB,SERVICE,DATA layer
  class STORAGE boundary
  class DB,FILES datastore
  class NOTIFY integration
```

/**
 * OpenFlowKit starter templates, one per family (spec 168). Each starts with
 * the `%% ofk 1` pragma; `ofkTemplates.test.ts` checks every one against the
 * real engine.
 */

export interface OfkTemplate {
  label: string;
  family: string;
  source: string;
}

export const OFK_TEMPLATES: readonly OfkTemplate[] = [
  {
    label: "Architecture (C4)",
    family: "architecture",
    source: `%% ofk 1
architecture
title: Shop
model {
  user = person "User" [icon: tabler/user]
  shop = system "Shop" {
    api = container "API" [tech: Node]
    db = store "Database"
  }
  user -> shop.api : HTTPS
  shop.api -> shop.db : reads
}
views {
  view container of shop
}`,
  },
  {
    label: "Flowchart",
    family: "flowchart",
    source: `%% ofk 1
flowchart right
  Client [blue] -> "API Gateway" [emerald] : HTTPS
  "API Gateway" -> Queue [queue, amber]
  Queue -> Worker
  Worker -> Store [cylinder, red]`,
  },
  {
    label: "Sequence",
    family: "sequence",
    source: `%% ofk 1
sequence
participant User [actor]
participant API
User -> API : request
API --> User : response`,
  },
  {
    label: "Entity relationship",
    family: "erd",
    source: `%% ofk 1
erd
users {
  id uuid pk
  email text unique
}
orders {
  id uuid pk
  user_id uuid fk
}
users ||--o{ orders : places`,
  },
  {
    label: "State machine",
    family: "state",
    source: `%% ofk 1
state
[*] -> Idle
Idle -> Running : start
Running -> Idle : stop
Running -> [*]`,
  },
  {
    label: "Class",
    family: "class",
    source: `%% ofk 1
class
Base {
  +id: int
  +save()
}
Order {
  +total(): int
}
Order --|> Base : extends`,
  },
  {
    label: "Mind map",
    family: "mindmap",
    source: `%% ofk 1
mindmap
central: Product
- Growth
  - SEO
  - Referrals
- Retention`,
  },
  {
    label: "Git graph",
    family: "gitgraph",
    source: `%% ofk 1
gitgraph
commit Initial
branch feature
commit Work
checkout main
merge feature`,
  },
  {
    label: "Chart",
    family: "chart",
    source: `%% ofk 1
chart bar
title: Monthly revenue
Revenue: Jan 12, Feb 19, Mar 9`,
  },
  {
    label: "Wireframe",
    family: "wireframe",
    source: `%% ofk 1
wireframe
title: Onboarding
screen Login [phone] {
  heading: Welcome back
  input: Email
  button: Sign in [primary]
}`,
  },
];

/** The Architecture starter, inserted by the slash command. */
export const OFK_DEFAULT_TEMPLATE: string = OFK_TEMPLATES[0].source;

/** Registers the Inspector tabs this feature owns. Other tabs register from their own modules. */

import { registerInspectorTab } from "../../core/inspectorTabs";
import { mountLinksTab } from "./linksTab";
import { mountLocalGraphTab } from "./localGraphTab";
import { mountOutlineTab } from "./outlineTab";
import { mountPropertiesTab } from "./propertiesTab";

registerInspectorTab({
  id: "outline",
  label: "Outline",
  icon: "list-tree",
  order: 10,
  mount: mountOutlineTab,
});

registerInspectorTab({
  id: "properties",
  label: "Front matter",
  icon: "symbol-property",
  order: 20,
  mount: mountPropertiesTab,
});

registerInspectorTab({
  id: "links",
  label: "Links",
  icon: "link",
  order: 30,
  mount: mountLinksTab,
});

registerInspectorTab({
  id: "localGraph",
  label: "Local graph",
  icon: "type-hierarchy",
  order: 35,
  mount: mountLocalGraphTab,
});

// Feature barrel — importing this file registers all editor features as side-effects.
// editor.ts imports this barrel once and never names individual features.

// Editor init features (register via featureRegistry):
import "./contextMenu";
import "./tableContextMenu";
import "./image/contextMenu";
import "./image/dragDrop";
import "./fileLinkDrop";
import "./image/clipboardHandling";
import "./keyboardShortcuts";
import "./linkHandling";
import "./inspector/inspectorFeature";
import "./aiPromptsLoader";
import "./extensionBridge";
import "./presentation";
import "./pageView";
import "./focusMode";
import "./ofkToDrawing"; // Convert to drawing… on ofk cards
import "./mermaidToOfk"; // Convert to OpenFlowKit… on mermaid cards

// Toolbar features (commands the toolbar renders from the registry):
import "./tableInsert";
import "./panelsInsert";
import "./emojiPicker";
import "./gitSync/gitSyncToolbar";
import "./image/picker";
import "../core/appCommands"; // file.*, view.*, app.* (right cluster and ⋯)
import "./aboutDialog";
// aiPromptsLoader also registers a toolbar contributor (already listed above)

// Host-message handlers (register via core/hostMessageRouter, ADR 0002).
// Imported statically: a module that is only import()ed is evaluated lazily,
// so its registrations would not exist when the message arrives.
import "./linkPreviewTooltip";
import "./openPropertiesTab";
import "./aiRefineUI";
import "./openflowCanvasInsert";
import "./editorContextReporter";
import "./deleteImpactDialog";
import "./brokenLinksSection";
import "./auditSection";
import "./issuesTab";
import "./reviewTab";
import "./gitSync/gitSyncFlow";
import "./diagramViewerApply";

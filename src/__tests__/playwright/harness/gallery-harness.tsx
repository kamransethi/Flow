/**
 * Component gallery: every shared UI component on one page, in Flow light or
 * dark (`?theme=light|dark`), for visual regression (component-gallery.visual.spec.ts).
 *
 * Floating surfaces (popover, hover card, tooltip) and modal <dialog>s are drawn
 * in flow so a full-page screenshot captures them; the page's own CSS
 * (gallery.html) only does that layout.
 */

import { useEffect, useRef, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { Badge, Chip } from "../../../webview/components/Badge";
import { Button } from "../../../webview/components/Button";
import { Dialog, type DialogProps } from "../../../webview/components/Dialog";
import { EmptyState } from "../../../webview/components/EmptyState";
import {
  Field,
  Input,
  Select,
  Textarea,
} from "../../../webview/components/Field";
import { FloatingBar } from "../../../webview/components/FloatingBar";
import { Icon } from "../../../webview/components/Icon";
import { IconButton } from "../../../webview/components/IconButton";
import { InlineError } from "../../../webview/components/InlineError";
import { InlineProgress } from "../../../webview/components/InlineProgress";
import { InlineStatus } from "../../../webview/components/InlineStatus";
import {
  Menu,
  MenuItem,
  MenuLabel,
  MenuSeparator,
} from "../../../webview/components/Menu";
import { ControlsSectionA } from "./gallery-controls-a";
import { ControlsSectionB } from "./gallery-controls-b";
import { PanelShell } from "../../../webview/components/PanelShell";
import { PanelStatus } from "../../../webview/components/PanelStatus";
import { SettingRow } from "../../../webview/components/SettingRow";
import { SidePanel } from "../../../webview/components/SidePanel";
import { SideNav } from "../../../webview/components/SideNav";
import { SearchField } from "../../../webview/components/SearchField";
import { Spinner } from "../../../webview/components/Spinner";
import { ToneStatus } from "../../../webview/components/ToneStatus";
import { UnsavedBar } from "../../../webview/components/UnsavedBar";
import { DialogSystem } from "../../../webview/core/dialogSystem";
import {
  createBadge,
  createButton,
  createChip,
  createIconButton,
  createSpinner,
} from "../../../webview/core/uiDomButtons";
import {
  createEmptyState,
  createField,
  createInlineError,
  createInlineProgress,
  createInlineStatus,
  createInput,
  createPanelStatus,
  createSelect,
  createTextarea,
} from "../../../webview/core/uiDomFields";
import {
  createMenu,
  type MenuEntry,
} from "../../../webview/core/uiDomOverlays";
import {
  createFloatingBar,
  createPanelShell,
  createSidePanel,
} from "../../../webview/core/uiDomPanels";
import { GAP_ICONS } from "../../../webview/icons/gapIcons";
import { applyFlowMode, isFlowTheme } from "../../../webview/shared/flowTheme";

const noop = (): void => {};

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="gallery-section" data-gallery-section={title}>
      <h2>{title}</h2>
      {children}
    </section>
  );
}

function Sub({ title, children }: { title: string; children: ReactNode }) {
  return (
    <>
      <h3>{title}</h3>
      {children}
    </>
  );
}

/** Mounts a plain-DOM builder's output. */
function Dom({ build }: { build: () => Node }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.replaceChildren(build());
  }, []);
  return <div ref={ref} />;
}

/** The React Dialog opens with showModal(); re-open it non-modally so it lays out in flow. */
function StaticDialog(props: Omit<DialogProps, "open" | "onCancel">) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const dialog = ref.current?.querySelector("dialog");
    if (!dialog) return;
    dialog.close();
    dialog.setAttribute("open", "");
    dialog.classList.add("gallery-static");
  }, []);
  return (
    <div ref={ref} className="gallery-dialog-slot">
      <Dialog {...props} open onCancel={noop} />
    </div>
  );
}

/** Runs a DialogSystem call that opens a modal, then moves the dialog into the page. */
function DomDialog({ open }: { open: () => unknown }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    void open();
    const dialogs = document.body.querySelectorAll<HTMLDialogElement>(
      ":scope > dialog.ui-dialog",
    );
    const dialog = dialogs[dialogs.length - 1];
    if (!dialog || !ref.current) return;
    ref.current.appendChild(dialog);
    dialog.classList.add("gallery-static");
  }, []);
  return <div ref={ref} className="gallery-dialog-slot" />;
}

const MENU_ITEMS: MenuEntry[] = [
  { type: "label", label: "Edit" },
  { type: "item", label: "Copy", icon: "copy", shortcut: "Ctrl+C" },
  { type: "item", label: "Rename", icon: "edit" },
  {
    type: "item",
    label: "Paste",
    icon: "clippy",
    disabled: true,
    disabledReason: "Nothing to paste",
  },
  { type: "separator" },
  { type: "checkbox", label: "Show line numbers", checked: true },
  { type: "radio", label: "Light", checked: true, group: "t" },
  { type: "radio", label: "Dark", group: "t" },
  { type: "item", label: "Delete", icon: "trash", danger: true },
];

const SELECT_OPTIONS = [
  { value: "ollama", label: "Ollama" },
  { value: "openai", label: "OpenAI" },
];

const ICON_NAMES = [
  "add",
  "check",
  "close",
  "copy",
  "edit",
  "error",
  "gear",
  "info",
  "link",
  "save",
  "search",
  "trash",
  "warning",
];

function Gallery() {
  return (
    <>
      <Section title="Buttons">
        <Sub title="Variants">
          <div className="gallery-row">
            <Button variant="primary">Primary</Button>
            <Button variant="secondary">Secondary</Button>
            <Button variant="ghost">Ghost</Button>
            <Button variant="danger" iconStart="trash">
              Danger
            </Button>
            <Button variant="danger" solid iconStart="trash">
              Delete (solid confirm)
            </Button>
          </div>
        </Sub>
        <Sub title="Sizes">
          <div className="gallery-row">
            <Button variant="primary" size="sm">
              Small
            </Button>
            <Button variant="primary" size="md">
              Medium
            </Button>
            <Button variant="primary" size="lg">
              Large
            </Button>
          </div>
        </Sub>
        <Sub title="With icons">
          <div className="gallery-row">
            <Button variant="primary" iconStart="add">
              New file
            </Button>
            <Button variant="secondary" iconEnd="chevron-down">
              Options
            </Button>
          </div>
        </Sub>
        <Sub title="Loading">
          <div className="gallery-row">
            <Button variant="primary" loading>
              Saving
            </Button>
            <Button variant="secondary" loading>
              Testing
            </Button>
          </div>
        </Sub>
        <Sub title="Disabled (with reason)">
          <div className="gallery-row">
            <Button variant="primary" disabled disabledReason="Fill in a name">
              Create
            </Button>
            <Button variant="secondary" disabled>
              Secondary
            </Button>
            <Button variant="danger" disabled>
              Danger
            </Button>
          </div>
        </Sub>
        <Sub title="IconButton">
          <div className="gallery-row">
            <IconButton icon="gear" label="Settings" size="sm" />
            <IconButton icon="gear" label="Settings" />
            <IconButton icon="gear" label="Settings" size="lg" />
            <IconButton icon="trash" label="Delete" danger />
            <IconButton icon="pinned" label="Pin" pressed />
            <IconButton icon="pinned" label="Pin" pressed={false} />
            <IconButton
              icon="save"
              label="Save"
              disabled
              disabledReason="Nothing to save"
            />
          </div>
        </Sub>
      </Section>

      <Section title="Icons">
        <Sub title="Codicons (14 / 16 / 20)">
          <div className="gallery-row">
            {ICON_NAMES.map((name) => (
              <span className="gallery-icon" key={name}>
                <span className="gallery-row">
                  <Icon name={name} size={14} />
                  <Icon name={name} size={16} />
                  <Icon name={name} size={20} />
                </span>
                {name}
              </span>
            ))}
          </div>
        </Sub>
        <Sub title="Gap icons">
          <div className="gallery-row">
            {Object.keys(GAP_ICONS).map((name) => (
              <span className="gallery-icon" key={name}>
                <Icon name={name} size={20} />
                {name}
              </span>
            ))}
          </div>
        </Sub>
      </Section>

      <Section title="Badge and Chip">
        <div className="gallery-row">
          <Badge>Neutral</Badge>
          <Badge variant="accent">Accent</Badge>
          <Badge variant="success">Success</Badge>
          <Badge variant="warning">Warning</Badge>
          <Badge variant="danger">Danger</Badge>
          <Badge variant="accent" size="sm">
            Small
          </Badge>
        </div>
        <Sub title="Chip">
          <div className="gallery-row">
            <Chip label="markdown" />
            <Chip label="accent" variant="accent" />
            <Chip label="removable" onRemove={noop} />
            <Chip label="removable small" size="sm" onRemove={noop} />
          </div>
        </Sub>
      </Section>

      <Section title="Spinner">
        <div className="gallery-row">
          <Spinner size="sm" />
          <Spinner size="md" />
          <Spinner size="lg" />
        </div>
      </Section>

      <Section title="Field">
        <div className="gallery-grid">
          <Field label="Name" description="Shown in the file list.">
            <Input placeholder="Untitled" />
          </Field>
          <Field label="Name" required error="Name is required.">
            <Input />
          </Field>
          <Field label="Provider" description="Used for chat.">
            <Select options={SELECT_OPTIONS} defaultValue="ollama" />
          </Field>
          <Field label="Provider" error="Pick a provider.">
            <Select options={SELECT_OPTIONS} />
          </Field>
          <Field label="Notes" description="Plain text.">
            <Textarea defaultValue="A few lines of notes." />
          </Field>
          <Field label="Notes" error="Too long.">
            <Textarea defaultValue="Over the limit." />
          </Field>
          <Field label="Locked">
            <Input
              defaultValue="read only value"
              disabledReason="Managed by your organisation"
            />
          </Field>
          <Field label="Sizes">
            <div className="gallery-col">
              <Input size="sm" defaultValue="Small" />
              <Input size="md" defaultValue="Medium" />
              <Input size="lg" defaultValue="Large" />
            </div>
          </Field>
        </div>
      </Section>

      <Section title="Inline feedback">
        <div className="gallery-col">
          <div className="gallery-row">
            <InlineStatus state="saving" />
            <InlineStatus state="saved" />
            <InlineStatus state="error" message="Could not save." />
          </div>
          <InlineProgress label="Indexing workspace" value={40} onStop={noop} />
          <InlineProgress label="Indexing workspace" />
          <InlineError
            message="Connection failed."
            reason="401 Unauthorized"
            hint="Check the token and the base URL."
            onRetry={noop}
            onDismiss={noop}
          />
        </div>
      </Section>

      <Section title="EmptyState and PanelStatus">
        <div className="gallery-grid">
          <EmptyState
            icon="search"
            title="No results"
            description="Try a different search."
            action={{ label: "Clear search", onClick: noop }}
          />
          <PanelStatus state="loading" />
          <PanelStatus
            state="empty"
            description="Add a file to get started."
            action={{ label: "New file", onClick: noop }}
          />
          <PanelStatus
            state="error"
            description="The host did not respond."
            action={{ label: "Retry", onClick: noop }}
          />
          <PanelStatus state="partial" />
        </div>
      </Section>

      <Section title="SideNav and SearchField">
        <div className="gallery-row" style={{ alignItems: "flex-start" }}>
          <SideNav
            label="Gallery sections"
            activeId="installed"
            onSelect={noop}
            groups={[
              {
                items: [
                  {
                    id: "all",
                    label: "All skills",
                    icon: "library",
                    count: 12,
                  },
                  {
                    id: "installed",
                    label: "Installed",
                    icon: "check-all",
                    count: 3,
                  },
                ],
              },
              {
                heading: "Categories",
                items: [
                  { id: "dev", label: "Developer Tools", count: 9 },
                  { id: "none", label: "Uncategorized", count: 0 },
                ],
              },
            ]}
          />
          <SearchField
            value="note"
            onChange={noop}
            placeholder="Search skills"
          />
        </div>
      </Section>

      <Section title="Menu">
        <div className="gallery-row" style={{ alignItems: "flex-start" }}>
          <Menu label="Data driven" items={MENU_ITEMS} />
          <Menu label="Hand written">
            <MenuLabel>Actions</MenuLabel>
            <MenuItem icon="copy" shortcut="Ctrl+C">
              Copy
            </MenuItem>
            <MenuItem icon="clippy" disabled disabledReason="Nothing to paste">
              Paste
            </MenuItem>
            <MenuSeparator />
            <MenuItem icon="trash" danger>
              Delete
            </MenuItem>
          </Menu>
        </div>
      </Section>

      <Section title="Popover, HoverCard and Tooltip">
        <div className="gallery-row" style={{ alignItems: "flex-start" }}>
          <div
            className="ui-popover gallery-static"
            data-open="true"
            role="dialog"
            aria-label="Popover"
          >
            Popover content with a short sentence.
          </div>
          <div
            className="ui-popover ui-hovercard gallery-static"
            data-open="true"
            role="group"
            aria-label="Hover card"
          >
            <strong>Hover card</strong>
            <div>Preview of a linked document.</div>
          </div>
          <div className="ui-tooltip gallery-static" role="tooltip">
            Tooltip text
          </div>
        </div>
      </Section>

      <Section title="FloatingBar">
        <div className="gallery-row">
          <FloatingBar label="Selection">
            <IconButton icon="bold" label="Bold" size="sm" />
            <IconButton icon="italic" label="Italic" size="sm" pressed />
            <IconButton icon="link" label="Link" size="sm" />
            <IconButton icon="trash" label="Delete" size="sm" danger />
          </FloatingBar>
        </div>
      </Section>

      <Section title="SidePanel">
        <div className="gallery-box gallery-box-panel">
          <SidePanel
            title="Inspector"
            resizable
            actions={<IconButton icon="refresh" label="Refresh" size="sm" />}
            footer={
              <>
                <Button variant="secondary">Cancel</Button>
                <Button variant="primary">Apply</Button>
              </>
            }
          >
            <p style={{ margin: 0 }}>Panel body content.</p>
          </SidePanel>
        </div>
      </Section>

      <Section title="PanelShell">
        <div className="gallery-box gallery-box-shell">
          <PanelShell
            title="Spreadsheet"
            fileName="budget-2026.xlsx"
            leading={<IconButton icon="list-flat" label="Outline" size="sm" />}
            primary={<Input size="sm" placeholder="Find" aria-label="Find" />}
            zoom={
              <>
                <IconButton icon="zoom-out" label="Zoom out" size="sm" />
                <IconButton icon="zoom-in" label="Zoom in" size="sm" />
              </>
            }
            fit={<IconButton icon="screen-full" label="Fit" size="sm" />}
            export={
              <Button variant="secondary" size="sm">
                Export
              </Button>
            }
            help={<IconButton icon="question" label="Help" size="sm" />}
            overflow={MENU_ITEMS.slice(1, 3)}
            actions={
              <>
                <Button variant="secondary" size="sm">
                  Cancel
                </Button>
                <Button variant="primary" size="sm">
                  Apply
                </Button>
              </>
            }
          >
            <p style={{ margin: 16 }}>Canvas</p>
          </PanelShell>
        </div>
        <Sub title="With status overlay">
          <div className="gallery-box gallery-box-shell">
            <PanelShell
              title="Graph"
              status={<PanelStatus state="loading" />}
            />
          </div>
        </Sub>
      </Section>

      <Section title="SettingRow">
        <div className="gallery-col" style={{ alignItems: "stretch" }}>
          <SettingRow
            label="Zoom level"
            description="Scales the editor."
            controlId="g-zoom"
            controlWidth="compact"
          >
            <Input id="g-zoom" defaultValue="100" />
          </SettingRow>
          <SettingRow
            label="Provider"
            description="Used for chat."
            controlId="g-prov"
            modified
            onReset={noop}
            workspaceOverride
            status={{ state: "saved" }}
          >
            <Select
              id="g-prov"
              options={SELECT_OPTIONS}
              defaultValue="openai"
            />
          </SettingRow>
          <SettingRow
            label="Endpoint"
            controlId="g-end"
            controlWidth="wide"
            validationError="Enter a valid URL."
          >
            <Input id="g-end" defaultValue="localhost" invalid />
          </SettingRow>
          <SettingRow
            label="Embedding model"
            description="Requires the knowledge graph."
            controlId="g-emb"
            disabledReason="Turn on the knowledge graph first."
            footer={<ToneStatus tone="neutral">Not reachable yet</ToneStatus>}
          >
            <Input id="g-emb" defaultValue="nomic-embed-text" disabled />
          </SettingRow>
          <SettingRow
            label="Save failed"
            controlId="g-fail"
            status={{ state: "error", message: "Could not save." }}
          >
            <Input id="g-fail" defaultValue="value" />
          </SettingRow>
        </div>
      </Section>

      <Section title="ToneStatus">
        <div className="gallery-col">
          <ToneStatus tone="success">Connected as alex</ToneStatus>
          <ToneStatus tone="info">Checking connection</ToneStatus>
          <ToneStatus tone="warning">Token expires soon</ToneStatus>
          <ToneStatus tone="neutral">Not configured</ToneStatus>
          <ToneStatus
            tone="error"
            reason="401 Unauthorized"
            hint="Check the token."
          >
            Connection failed
          </ToneStatus>
        </div>
      </Section>

      <Section title="UnsavedBar">
        <div className="gallery-col" style={{ alignItems: "stretch" }}>
          <UnsavedBar
            message="You have unsaved changes."
            primaryLabel="Apply"
            onPrimary={noop}
            onDiscard={noop}
          />
          <UnsavedBar
            message="You have unsaved changes."
            primaryLabel="Apply"
            busy
            busyLabel="Applying"
            onPrimary={noop}
            onDiscard={noop}
          />
          <UnsavedBar
            message="Fix the errors to continue."
            primaryLabel="Apply"
            primaryDisabled
            primaryDisabledReason="Name is required"
            onPrimary={noop}
            onDiscard={noop}
          />
        </div>
      </Section>

      <Section title="Dialog (React)">
        <div className="gallery-col">
          <Sub title="Form">
            <StaticDialog
              title="Rename file"
              primary={{ label: "Rename", onClick: noop }}
            >
              <Field label="Name" required description="Without extension.">
                <Input defaultValue="notes" />
              </Field>
            </StaticDialog>
          </Sub>
          <Sub title="Destructive confirm">
            <StaticDialog
              title="Delete file?"
              size="sm"
              destructive={{ confirmLabel: "Delete", onClick: noop }}
            >
              <p style={{ margin: 0 }}>notes.md will be moved to the trash.</p>
            </StaticDialog>
          </Sub>
          <Sub title="Async error">
            <StaticDialog
              title="Publish"
              primary={{ label: "Publish", onClick: noop }}
              error="The server rejected the request."
            >
              <p style={{ margin: 0 }}>Publish this page.</p>
            </StaticDialog>
          </Sub>
          <Sub title="Pending">
            <StaticDialog
              title="Publish"
              primary={{ label: "Publish", onClick: noop }}
              pending
              pendingLabel="Publishing..."
            >
              <p style={{ margin: 0 }}>Publish this page.</p>
            </StaticDialog>
          </Sub>
          <Sub title="Disabled primary with hint">
            <StaticDialog
              title="New note"
              primary={{
                label: "Create",
                onClick: noop,
                disabled: true,
                disabledReason:
                  "Create is unavailable until you fill in: Name.",
              }}
              secondary={{ label: "Save draft", onClick: noop }}
              destructive={{ label: "Discard", onClick: noop }}
            >
              <Field label="Name" required>
                <Input />
              </Field>
            </StaticDialog>
          </Sub>
        </div>
      </Section>

      <Section title="DOM builders">
        <Sub title="Buttons, badges, chips">
          <Dom
            build={() => {
              const row = document.createElement("div");
              row.className = "gallery-row";
              row.append(
                createButton({ label: "Primary", variant: "primary" }),
                createButton({ label: "Secondary", variant: "secondary" }),
                createButton({ label: "Ghost", variant: "ghost" }),
                createButton({
                  label: "Danger",
                  variant: "danger",
                  iconStart: "trash",
                }),
                createButton({
                  label: "Disabled",
                  variant: "primary",
                  disabled: true,
                  disabledReason: "Fill in a name",
                }),
                createButton({
                  label: "Loading",
                  variant: "secondary",
                  loading: true,
                }),
                createIconButton({ icon: "gear", label: "Settings" }),
                createSpinner({ size: "md" }),
                createBadge("Badge", { variant: "success" }),
                createChip({ label: "chip", onRemove: noop }),
              );
              return row;
            }}
          />
        </Sub>
        <Sub title="Fields">
          <div className="gallery-grid">
            <Dom
              build={() =>
                createField({
                  label: "Name",
                  description: "Shown in the file list.",
                  required: true,
                  control: createInput({ placeholder: "Untitled" }),
                })
              }
            />
            <Dom
              build={() =>
                createField({
                  label: "Name",
                  error: "Name is required.",
                  control: createInput({ invalid: true }),
                })
              }
            />
            <Dom
              build={() =>
                createField({
                  label: "Provider",
                  control: createSelect({
                    options: SELECT_OPTIONS,
                    value: "openai",
                  }),
                })
              }
            />
            <Dom
              build={() =>
                createField({
                  label: "Notes",
                  control: createTextarea({ value: "A few lines of notes." }),
                })
              }
            />
          </div>
        </Sub>
        <Sub title="Feedback">
          <div className="gallery-col">
            <Dom build={() => createInlineStatus("saved")} />
            <Dom build={() => createInlineStatus("error", "Could not save.")} />
            <Dom
              build={() =>
                createInlineProgress({ label: "Indexing", value: 60 })
              }
            />
            <Dom
              build={() =>
                createInlineError({
                  message: "Connection failed.",
                  reason: "401 Unauthorized",
                  hint: "Check the token.",
                  onRetry: noop,
                })
              }
            />
            <Dom
              build={() =>
                createEmptyState({
                  icon: "search",
                  title: "No results",
                  description: "Try a different search.",
                })
              }
            />
            <Dom build={() => createPanelStatus({ state: "partial" })} />
          </div>
        </Sub>
        <Sub title="Menu, FloatingBar, SidePanel, PanelShell">
          <div className="gallery-row" style={{ alignItems: "flex-start" }}>
            <Dom build={() => createMenu(MENU_ITEMS, { label: "Menu" }).el} />
            <Dom
              build={() =>
                createFloatingBar({
                  label: "Selection",
                  children: [
                    createIconButton({
                      icon: "bold",
                      label: "Bold",
                      size: "sm",
                    }),
                    createIconButton({
                      icon: "italic",
                      label: "Italic",
                      size: "sm",
                    }),
                  ],
                })
              }
            />
          </div>
          <div className="gallery-box gallery-box-panel">
            <Dom
              build={() =>
                createSidePanel({
                  title: "Inspector",
                  body: document.createTextNode("Panel body content."),
                }).el
              }
            />
          </div>
          <div className="gallery-box gallery-box-shell">
            <Dom
              build={() => {
                const shell = createPanelShell({
                  title: "Graph",
                  fileName: "vault",
                  leading: createIconButton({
                    icon: "list-flat",
                    label: "Outline",
                    size: "sm",
                  }),
                  zoom: [
                    createIconButton({
                      icon: "zoom-out",
                      label: "Zoom out",
                      size: "sm",
                    }),
                    createIconButton({
                      icon: "zoom-in",
                      label: "Zoom in",
                      size: "sm",
                    }),
                  ],
                  actions: createButton({
                    label: "Apply",
                    variant: "primary",
                    size: "sm",
                  }),
                  body: document.createTextNode("Canvas"),
                });
                return shell.el;
              }}
            />
          </div>
        </Sub>
      </Section>

      <ControlsSectionA />
      <ControlsSectionB />

      <Section title="DialogSystem">
        <div className="gallery-col">
          <Sub title="form()">
            <DomDialog
              open={() =>
                DialogSystem.form({
                  title: "Rename file",
                  primary: "Rename",
                  fields: [
                    {
                      name: "name",
                      label: "Name",
                      value: "notes",
                      required: true,
                      hint: "Without extension.",
                    },
                    {
                      name: "kind",
                      label: "Kind",
                      type: "select",
                      value: "ollama",
                      options: SELECT_OPTIONS,
                    },
                  ],
                })
              }
            />
          </Sub>
          <Sub title="confirm(), destructive">
            <DomDialog
              open={() =>
                DialogSystem.confirm({
                  title: "Delete file?",
                  message: "notes.md will be moved to the trash.",
                  confirmLabel: "Delete",
                  destructive: true,
                })
              }
            />
          </Sub>
          <Sub title="openForm(), required field empty">
            <DomDialog
              open={() =>
                DialogSystem.openForm({
                  title: "New note",
                  primary: "Create",
                  fields: [{ name: "name", label: "Name", required: true }],
                })
              }
            />
          </Sub>
          <Sub title="openForm(), async error">
            <DomDialog
              open={() => {
                const handle = DialogSystem.openForm({
                  title: "Publish",
                  primary: "Publish",
                  body: "Publish this page.",
                  onSubmit: () =>
                    Promise.reject(
                      new Error("The server rejected the request."),
                    ),
                });
                handle.dialog.querySelector("form")?.requestSubmit();
              }}
            />
          </Sub>
        </div>
      </Section>
    </>
  );
}

const root = document.getElementById("gallery-root");
if (!root) throw new Error("#gallery-root missing");

const requested = new URLSearchParams(window.location.search).get("theme");
applyFlowMode(isFlowTheme(requested) ? requested : "light");

createRoot(root).render(<Gallery />);

// Dialog adoption and the async error path settle after the first commit.
void document.fonts.ready.then(
  () =>
    new Promise<void>((resolve) =>
      window.setTimeout(() => {
        (document.activeElement as HTMLElement | null)?.blur();
        document.body.dataset.galleryReady = "true";
        resolve();
      }, 100),
    ),
);

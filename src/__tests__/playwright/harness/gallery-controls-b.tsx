/**
 * Gallery sections for the combobox, number field, inline status tones and
 * chip variants. Each state renders through the React component and the DOM
 * builder twin.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Chip } from "../../../webview/components/Badge";
import { Combobox } from "../../../webview/components/Combobox";
import { Field, NumberInput } from "../../../webview/components/Field";
import { InlineStatus } from "../../../webview/components/InlineStatus";
import type { ComboboxOption } from "../../../webview/core/uiComboboxModel";
import type { BadgeVariant } from "../../../webview/core/uiButtonModel";
import { createChip } from "../../../webview/core/uiDomButtons";
import { createCombobox } from "../../../webview/core/uiDomCombobox";
import {
  createField,
  createInlineStatus,
  createNumberInput,
  setFieldError,
  type InlineStatusState,
} from "../../../webview/core/uiDomFields";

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

function Dom({ build }: { build: () => Node }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.replaceChildren(build());
  }, []);
  return <div ref={ref} />;
}

const PROJECTS: ComboboxOption[] = [
  { value: "PROJ", label: "PROJ — Platform", group: "Recent" },
  { value: "ALPHA", label: "ALPHA — Alpha team", group: "All projects" },
  { value: "BETA", label: "BETA — Beta team", group: "All projects" },
  {
    value: "OLD",
    label: "OLD — Archived",
    group: "All projects",
    disabled: true,
  },
];

/**
 * A combobox with its list open, laid out in flow so a full-page screenshot
 * captures it (the live popup is a top-layer popover).
 */
function openInFlow(
  build: () => ReturnType<typeof createCombobox>,
  typed?: string,
): Node {
  const wrap = document.createElement("div");
  wrap.className = "gallery-popover-slot";
  const handle = build();
  wrap.appendChild(handle.root);
  queueMicrotask(() => {
    handle.open();
    if (typed) {
      handle.input.value = typed;
      handle.input.dispatchEvent(new Event("input", { bubbles: true }));
    }
    const popup = wrap.querySelector<HTMLElement>(".ui-combobox-popup");
    if (popup) {
      popup.removeAttribute("popover");
      popup.style.position = "static";
      popup.style.marginTop = "var(--space-4)";
    }
  });
  return wrap;
}

function fieldWith(label: string, control: HTMLElement, error?: string) {
  const field = createField({ label, control });
  if (error) setFieldError(field, error);
  return field;
}

function ComboboxStates() {
  const [value, setValue] = useState("PROJ");
  return (
    <>
      <Sub title="Closed, React">
        <div className="gallery-row">
          <Field label="Project">
            <Combobox
              options={PROJECTS}
              value={value}
              onValueChange={setValue}
              placeholder="Search projects…"
            />
          </Field>
          <Field label="Empty">
            <Combobox
              options={PROJECTS}
              value=""
              onValueChange={noop}
              placeholder="Search projects…"
            />
          </Field>
          <Field label="With error" error="Choose a project.">
            <Combobox options={PROJECTS} value="" onValueChange={noop} />
          </Field>
          <Field label="Disabled">
            <Combobox
              options={PROJECTS}
              value=""
              onValueChange={noop}
              disabled
            />
          </Field>
        </div>
      </Sub>
      <Sub title="Closed, DOM">
        <div className="gallery-row">
          <Dom
            build={() =>
              fieldWith(
                "Project",
                createCombobox({ options: PROJECTS, value: "PROJ" }).root,
              )
            }
          />
          <Dom
            build={() =>
              fieldWith(
                "With error",
                createCombobox({ options: PROJECTS }).root,
                "Choose a project.",
              )
            }
          />
        </div>
      </Sub>
    </>
  );
}

function ComboboxOpen() {
  const loading = () =>
    createCombobox({
      loadOptions: () => new Promise<ComboboxOption[]>(() => undefined),
      debounceMs: 0,
      placeholder: "Search projects…",
    });
  const failed = () =>
    createCombobox({
      loadOptions: () => Promise.reject(new Error("Network unreachable")),
      debounceMs: 0,
    });
  return (
    <>
      <Sub title="Open, grouped options">
        <Dom
          build={() => openInFlow(() => createCombobox({ options: PROJECTS }))}
        />
      </Sub>
      <Sub title="Filtering with highlighted match">
        <Dom
          build={() =>
            openInFlow(() => createCombobox({ options: PROJECTS }), "alp")
          }
        />
      </Sub>
      <Sub title="Loading">
        <Dom build={() => openInFlow(loading)} />
      </Sub>
      <Sub title="Empty">
        <Dom
          build={() =>
            openInFlow(
              () =>
                createCombobox({
                  options: PROJECTS,
                  emptyText: "No projects found",
                }),
              "zzz",
            )
          }
        />
      </Sub>
      <Sub title="Error with retry">
        <Dom build={() => openInFlow(failed)} />
      </Sub>
    </>
  );
}

export function ControlsSectionB() {
  const [count, setCount] = useState<number | null>(3);
  const [empty, setEmpty] = useState<number | null>(null);
  const tones: InlineStatusState[] = ["warning", "info", "neutral"];
  const chipTones: BadgeVariant[] = [
    "neutral",
    "info",
    "success",
    "warning",
    "danger",
    "accent",
  ];
  return (
    <>
      <Section title="Combobox">
        <ComboboxStates />
        <ComboboxOpen />
      </Section>

      <Section title="Number field">
        <Sub title="React">
          <div className="gallery-row">
            <Field label="Columns" description="1 to 10">
              <NumberInput
                value={count}
                min={1}
                max={10}
                integer
                onValueChange={setCount}
              />
            </Field>
            <Field label="Empty" description="Emptied stays empty, never NaN">
              <NumberInput value={empty} onValueChange={setEmpty} />
            </Field>
            <Field
              label="Out of range"
              error="Enter a whole number between 1 and 10"
            >
              <NumberInput
                value={42}
                min={1}
                max={10}
                integer
                onValueChange={noop}
              />
            </Field>
            <Field label="Disabled">
              <NumberInput value={3} onValueChange={noop} disabled />
            </Field>
          </div>
        </Sub>
        <Sub title="DOM">
          <div className="gallery-row">
            <Dom
              build={() =>
                fieldWith(
                  "Columns",
                  createNumberInput({
                    value: 3,
                    min: 1,
                    max: 10,
                    integer: true,
                  }),
                )
              }
            />
            <Dom
              build={() =>
                fieldWith(
                  "Out of range",
                  createNumberInput({
                    value: 42,
                    min: 1,
                    max: 10,
                    integer: true,
                  }),
                  "Enter a whole number between 1 and 10",
                )
              }
            />
          </div>
        </Sub>
      </Section>

      <Section title="Inline status tones">
        <Sub title="React">
          <div className="gallery-row">
            {tones.map((t) => (
              <InlineStatus key={t} state={t} message={`${t} message`} />
            ))}
            <InlineStatus state="saved" message="success message" />
            <InlineStatus state="error" message="error message" />
          </div>
        </Sub>
        <Sub title="DOM">
          <div className="gallery-row">
            {tones.map((t) => (
              <Dom
                key={t}
                build={() => createInlineStatus(t, `${t} message`)}
              />
            ))}
            <Dom build={() => createInlineStatus("saved", "success message")} />
            <Dom build={() => createInlineStatus("error", "error message")} />
          </div>
        </Sub>
      </Section>

      <Section title="Chip variants">
        <Sub title="React: tones">
          <div className="gallery-row">
            {chipTones.map((t) => (
              <Chip key={t} label={t} variant={t} />
            ))}
          </div>
        </Sub>
        <Sub title="React: selected and removable">
          <div className="gallery-row">
            <Chip label="Selected" variant="info" selected />
            <Chip label="Removable" variant="neutral" onRemove={noop} />
            <Chip
              label="Selected removable"
              variant="accent"
              selected
              onRemove={noop}
            />
            <Chip label="Small" variant="success" size="sm" />
          </div>
        </Sub>
        <Sub title="DOM">
          <div className="gallery-row">
            {chipTones.map((t) => (
              <Dom key={t} build={() => createChip({ label: t, variant: t })} />
            ))}
            <Dom
              build={() =>
                createChip({
                  label: "Selected removable",
                  variant: "info",
                  selected: true,
                  onRemove: noop,
                })
              }
            />
          </div>
        </Sub>
      </Section>
    </>
  );
}

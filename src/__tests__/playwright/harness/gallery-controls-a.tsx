/**
 * Gallery sections for the toggle-type controls: checkbox, radio, switch,
 * slider, segmented control and tabs. Each state renders through the React
 * component and the DOM builder twin.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Checkbox } from "../../../webview/components/Checkbox";
import { RadioGroup } from "../../../webview/components/Radio";
import { SegmentedControl } from "../../../webview/components/SegmentedControl";
import { Slider } from "../../../webview/components/Slider";
import { Switch } from "../../../webview/components/Switch";
import { Tabs } from "../../../webview/components/Tabs";
import {
  createCheckbox,
  createRadioGroup,
  createSegmentedControl,
  createSlider,
  createSwitch,
  createTabs,
} from "../../../webview/core/uiDomControls";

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

const CHOICES = [
  { value: "a", label: "Relative to document", hint: "Next to the .md file" },
  { value: "b", label: "Workspace root", hint: "Shared media folder" },
  { value: "c", label: "Ask each time", disabled: true },
];

const VIEWS = [
  { value: "list", label: "List", icon: "list-unordered" },
  { value: "grid", label: "Grid", icon: "layout" },
  { value: "tree", label: "Tree", icon: "list-tree", disabled: true },
];

const TABS = [
  { value: "general", label: "General" },
  { value: "advanced", label: "Advanced", icon: "settings-gear" },
  { value: "beta", label: "Beta", disabled: true },
];

function ReactToggles() {
  const [radio, setRadio] = useState("a");
  return (
    <div className="gallery-col">
      <div className="gallery-row">
        <Checkbox label="Unchecked" readOnly />
        <Checkbox label="Checked" checked readOnly />
        <Checkbox label="Indeterminate" indeterminate readOnly />
        <Checkbox label="Small" size="sm" checked readOnly />
      </div>
      <div className="gallery-row">
        <Checkbox
          label="With hint"
          hint="Shown under the label"
          checked
          readOnly
        />
        <Checkbox label="Disabled" disabled readOnly />
        <Checkbox
          label="Disabled with reason"
          checked
          disabled
          disabledReason="Sign in to change this"
          readOnly
        />
      </div>
      <div className="gallery-row">
        <Switch label="Off" readOnly />
        <Switch label="On" checked readOnly />
        <Switch label="Small" size="sm" checked readOnly />
        <Switch label="Hint" hint="Applies on save" checked readOnly />
        <Switch
          label="Disabled"
          checked
          disabled
          disabledReason="Managed by policy"
          readOnly
        />
      </div>
      <div className="gallery-row" style={{ alignItems: "flex-start" }}>
        <RadioGroup
          legend="Vertical"
          options={CHOICES}
          value={radio}
          onChange={setRadio}
        />
        <RadioGroup
          legend="Horizontal"
          orientation="horizontal"
          options={CHOICES.slice(0, 2)}
          value="b"
          onChange={noop}
        />
        <RadioGroup
          legend="Disabled"
          options={CHOICES.slice(0, 2)}
          value="a"
          disabled
          disabledReason="Not available offline"
          onChange={noop}
        />
      </div>
    </div>
  );
}

function DomToggles() {
  return (
    <div className="gallery-col">
      <div className="gallery-row">
        <Dom build={() => createCheckbox({ label: "Unchecked" })} />
        <Dom
          build={() => createCheckbox({ label: "Checked", checked: true })}
        />
        <Dom
          build={() =>
            createCheckbox({ label: "Indeterminate", indeterminate: true })
          }
        />
        <Dom
          build={() =>
            createCheckbox({ label: "Small", size: "sm", checked: true })
          }
        />
      </div>
      <div className="gallery-row">
        <Dom
          build={() =>
            createCheckbox({
              label: "With hint",
              hint: "Shown under the label",
              checked: true,
            })
          }
        />
        <Dom
          build={() => createCheckbox({ label: "Disabled", disabled: true })}
        />
        <Dom
          build={() =>
            createCheckbox({
              label: "Disabled with reason",
              checked: true,
              disabledReason: "Sign in to change this",
            })
          }
        />
      </div>
      <div className="gallery-row">
        <Dom build={() => createSwitch({ label: "Off" })} />
        <Dom build={() => createSwitch({ label: "On", checked: true })} />
        <Dom
          build={() =>
            createSwitch({ label: "Small", size: "sm", checked: true })
          }
        />
        <Dom
          build={() =>
            createSwitch({
              label: "Hint",
              hint: "Applies on save",
              checked: true,
            })
          }
        />
        <Dom
          build={() =>
            createSwitch({
              label: "Disabled",
              checked: true,
              disabledReason: "Managed by policy",
            })
          }
        />
      </div>
      <div className="gallery-row" style={{ alignItems: "flex-start" }}>
        <Dom
          build={() =>
            createRadioGroup({
              legend: "Vertical",
              options: CHOICES,
              value: "a",
            })
          }
        />
        <Dom
          build={() =>
            createRadioGroup({
              legend: "Horizontal",
              orientation: "horizontal",
              options: CHOICES.slice(0, 2),
              value: "b",
            })
          }
        />
        <Dom
          build={() =>
            createRadioGroup({
              legend: "Disabled",
              options: CHOICES.slice(0, 2),
              value: "a",
              disabled: true,
              disabledReason: "Not available offline",
            })
          }
        />
      </div>
    </div>
  );
}

function ReactSliders() {
  const [v, setV] = useState(40);
  return (
    <div className="gallery-col">
      <Slider value={v} min={0} max={100} onChange={setV} aria-label="Value" />
      <Slider
        value={1.5}
        min={0.5}
        max={3}
        step={0.1}
        formatValue={(x) => `${x.toFixed(1)}x`}
        onChange={noop}
        aria-label="Zoom"
      />
      <Slider
        value={70}
        min={0}
        max={100}
        size="sm"
        formatValue={null}
        onChange={noop}
        aria-label="No readout"
      />
      <Slider
        value={30}
        min={0}
        max={100}
        disabled
        disabledReason="Turn on auto layout first"
        onChange={noop}
        aria-label="Disabled"
      />
    </div>
  );
}

function DomSliders() {
  return (
    <div className="gallery-col">
      <Dom
        build={() =>
          createSlider({ value: 40, min: 0, max: 100, ariaLabel: "Value" })
        }
      />
      <Dom
        build={() =>
          createSlider({
            value: 1.5,
            min: 0.5,
            max: 3,
            step: 0.1,
            formatValue: (x) => `${x.toFixed(1)}x`,
            ariaLabel: "Zoom",
          })
        }
      />
      <Dom
        build={() =>
          createSlider({
            value: 70,
            min: 0,
            max: 100,
            size: "sm",
            formatValue: null,
            ariaLabel: "No readout",
          })
        }
      />
      <Dom
        build={() =>
          createSlider({
            value: 30,
            min: 0,
            max: 100,
            disabledReason: "Turn on auto layout first",
            ariaLabel: "Disabled",
          })
        }
      />
    </div>
  );
}

function ReactSegmented() {
  const [view, setView] = useState("list");
  const [tab, setTab] = useState("general");
  return (
    <div className="gallery-col">
      <div className="gallery-row">
        <SegmentedControl
          label="View"
          options={VIEWS}
          value={view}
          onChange={setView}
        />
        <SegmentedControl
          label="View small"
          size="sm"
          options={VIEWS.slice(0, 2)}
          value="grid"
          onChange={noop}
        />
        <SegmentedControl
          label="Icons"
          iconOnly
          options={VIEWS.slice(0, 2)}
          value="list"
          onChange={noop}
        />
        <SegmentedControl
          label="Disabled"
          disabled
          options={VIEWS.slice(0, 2)}
          value="list"
          onChange={noop}
        />
      </div>
      <Tabs label="Sections" tabs={TABS} value={tab} onChange={setTab}>
        <p>Panel for {tab}</p>
      </Tabs>
      <Tabs
        label="Small tabs"
        size="sm"
        tabs={TABS.slice(0, 2)}
        value="advanced"
        onChange={noop}
      />
    </div>
  );
}

function DomSegmented() {
  return (
    <div className="gallery-col">
      <div className="gallery-row">
        <Dom
          build={() =>
            createSegmentedControl({
              label: "View",
              options: VIEWS,
              value: "list",
            })
          }
        />
        <Dom
          build={() =>
            createSegmentedControl({
              label: "View small",
              size: "sm",
              options: VIEWS.slice(0, 2),
              value: "grid",
            })
          }
        />
        <Dom
          build={() =>
            createSegmentedControl({
              label: "Icons",
              iconOnly: true,
              options: VIEWS.slice(0, 2),
              value: "list",
            })
          }
        />
        <Dom
          build={() =>
            createSegmentedControl({
              label: "Disabled",
              disabled: true,
              options: VIEWS.slice(0, 2),
              value: "list",
            })
          }
        />
      </div>
      <Dom
        build={() => {
          const general = document.createElement("p");
          general.textContent = "Panel for general";
          const advanced = document.createElement("p");
          advanced.textContent = "Panel for advanced";
          return createTabs({
            label: "Sections",
            tabs: TABS,
            value: "general",
            panels: { general, advanced },
          });
        }}
      />
      <Dom
        build={() =>
          createTabs({
            label: "Small tabs",
            size: "sm",
            tabs: TABS.slice(0, 2),
            value: "advanced",
          })
        }
      />
    </div>
  );
}

export function ControlsSectionA() {
  return (
    <>
      <Section title="Checkbox / Radio / Switch">
        <Sub title="React">
          <ReactToggles />
        </Sub>
        <Sub title="DOM builder">
          <DomToggles />
        </Sub>
      </Section>
      <Section title="Slider">
        <Sub title="React">
          <ReactSliders />
        </Sub>
        <Sub title="DOM builder">
          <DomSliders />
        </Sub>
      </Section>
      <Section title="Segmented control and Tabs">
        <Sub title="React">
          <ReactSegmented />
        </Sub>
        <Sub title="DOM builder">
          <DomSegmented />
        </Sub>
      </Section>
    </>
  );
}

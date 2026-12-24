/**
 * Spec 158: the outline itself. One collapsible group per slide or section,
 * one row per block element, one field per text run. Group bodies render only
 * while open, so pages with thousands of fields stay responsive.
 */
import type { KeyboardEvent } from "react";
import { Textarea } from "../components/Field";
import type {
  HtmlOutlineField,
  HtmlOutlineGroup,
} from "../../shared/htmlOutline";

export const fieldDomId = (id: number) => `ho-field-${id}`;

export interface OutlineGroupsProps {
  groups: HtmlOutlineGroup[];
  closed: ReadonlySet<number>;
  query: string;
  value(id: number): string;
  /** The selected field (picked here or on the slide); drawn as selected. */
  current: number | null;
  onToggle(groupId: number, open: boolean): void;
  onInput(id: number, value: string): void;
  onFocus(field: HtmlOutlineField, group: HtmlOutlineGroup): void;
  onBlur(id: number): void;
}

function matches(text: string, query: string): boolean {
  return text.toLowerCase().includes(query);
}

/** Enter in a one-line field moves to the next field instead of adding a line. */
function onFieldKeyDown(
  e: KeyboardEvent<HTMLTextAreaElement>,
  multiline: boolean,
) {
  if (multiline || e.key !== "Enter" || e.shiftKey || e.altKey) return;
  e.preventDefault();
  const all = Array.from(
    document.querySelectorAll<HTMLTextAreaElement>(".ho-textarea"),
  );
  const next = all[all.indexOf(e.currentTarget) + 1];
  next?.focus();
}

export function OutlineGroups({
  groups,
  closed,
  query,
  value,
  current,
  onToggle,
  onInput,
  onFocus,
  onBlur,
}: OutlineGroupsProps) {
  const q = query.trim().toLowerCase();
  return (
    <>
      {groups.map((group) => {
        const blocks = group.blocks
          .map((b) => ({
            ...b,
            fields: q
              ? b.fields.filter(
                  (f) =>
                    matches(value(f.id), q) ||
                    matches(b.label, q) ||
                    matches(group.title, q),
                )
              : b.fields,
          }))
          .filter((b) => b.fields.length > 0);
        if (blocks.length === 0) return null;
        const open = q !== "" || !closed.has(group.id);
        return (
          <details
            key={group.id}
            className="ho-group"
            data-kind={group.kind}
            open={open}
            onToggle={(e) => {
              const now = (e.currentTarget as HTMLDetailsElement).open;
              if (now !== open) onToggle(group.id, now);
            }}
          >
            <summary className="ho-group-title">{group.title}</summary>
            {open ? (
              <div className="ho-group-body">
                {blocks.map((block, i) => (
                  <div className="ho-block" key={`${group.id}-${i}`}>
                    <div className="ho-block-label">{block.label}</div>
                    {block.fields.map((f) => (
                      <div
                        className="ho-field"
                        key={f.id}
                        data-current={f.id === current || undefined}
                      >
                        {f.inline ? (
                          <span className="ho-inline">{f.inline}</span>
                        ) : null}
                        <Textarea
                          id={fieldDomId(f.id)}
                          className="ho-textarea"
                          rows={1}
                          aria-label={
                            f.inline
                              ? `${block.label}, ${f.inline}`
                              : block.label
                          }
                          data-multiline={String(f.multiline)}
                          value={value(f.id)}
                          spellCheck
                          onChange={(e) => onInput(f.id, e.currentTarget.value)}
                          onFocus={() => onFocus(f, group)}
                          onBlur={() => onBlur(f.id)}
                          onKeyDown={(e) => onFieldKeyDown(e, f.multiline)}
                        />
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            ) : null}
          </details>
        );
      })}
    </>
  );
}

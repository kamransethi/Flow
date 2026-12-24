import {
  Fragment,
  useEffect,
  useRef,
  type KeyboardEvent,
  type RefObject,
} from "react";
import { Badge } from "../../components/Badge";
import { EmptyState } from "../../components/EmptyState";
import { SearchField } from "../../components/SearchField";
import {
  splitByMarks,
  type MarkRange,
  type SettingSearchGroup,
  type SettingSearchResult,
} from "../../settings/settingsSearch";

export const SEARCH_PLACEHOLDER = "Search all settings";

interface SettingsSearchFieldProps {
  value: string;
  onChange: (value: string) => void;
  /** Wrapper element; the panel focuses the input inside it. */
  rootRef: RefObject<HTMLDivElement | null>;
  /** Enter opens the best match; ArrowDown moves into the results. */
  onSubmit: () => void;
  onArrowDown: () => void;
}

export function SettingsSearchField({
  value,
  onChange,
  rootRef,
  onSubmit,
  onArrowDown,
}: SettingsSearchFieldProps) {
  // Escape (clear first, then the panel closes) is SearchField's own.
  function handleKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter") {
      e.preventDefault();
      onSubmit();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      onArrowDown();
    }
  }

  return (
    <SearchField
      value={value}
      onChange={onChange}
      placeholder={SEARCH_PLACEHOLDER}
      rootRef={rootRef}
      data-testid="settings-search-input"
      onKeyDown={handleKeyDown}
    />
  );
}

function Highlighted({ text, marks }: { text: string; marks: MarkRange[] }) {
  return (
    <>
      {splitByMarks(text, marks).map((segment, i) =>
        segment.mark ? (
          <mark className="settings-search-mark" key={i}>
            {segment.text}
          </mark>
        ) : (
          <Fragment key={i}>{segment.text}</Fragment>
        ),
      )}
    </>
  );
}

function breadcrumb(result: SettingSearchResult): string {
  const { entry } = result;
  if (entry.kind === "page") return "Page";
  const section = entry.section.replace(" / ", " \u203a ");
  return section;
}

interface SettingsSearchResultsProps {
  query: string;
  groups: SettingSearchGroup[];
  onSelect: (result: SettingSearchResult) => void;
  onClear: () => void;
  /** Bumps to move focus onto the first result. */
  focusFirstSignal: number;
}

export function SettingsSearchResults({
  query,
  groups,
  onSelect,
  onClear,
  focusFirstSignal,
}: SettingsSearchResultsProps) {
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (focusFirstSignal === 0) return;
    listRef.current?.querySelector<HTMLButtonElement>("button")?.focus();
  }, [focusFirstSignal]);

  if (groups.length === 0) {
    return (
      <div
        className="settings-search-results"
        data-testid="settings-search-empty"
      >
        <EmptyState
          icon="search"
          title={`No settings match \u201c${query.trim()}\u201d`}
          description="Check the spelling or try a shorter word."
          action={{ label: "Clear search", onClick: onClear }}
        />
      </div>
    );
  }

  function moveFocus(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    const buttons = [
      ...(listRef.current?.querySelectorAll<HTMLButtonElement>("button") ?? []),
    ];
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (at < 0) return;
    e.preventDefault();
    const next = e.key === "ArrowDown" ? at + 1 : at - 1;
    if (next < 0) {
      document
        .querySelector<HTMLInputElement>(
          '[data-testid="settings-search-input"]',
        )
        ?.focus();
      return;
    }
    buttons[Math.min(next, buttons.length - 1)]?.focus();
  }

  return (
    <div
      className="settings-search-results"
      ref={listRef}
      onKeyDown={moveFocus}
      data-testid="settings-search-results"
    >
      {groups.map((group) => (
        <section
          className="settings-search-group"
          key={group.pageId}
          aria-label={`${group.pageLabel} results`}
        >
          <h2 className="settings-search-group-title">{group.pageLabel}</h2>
          <ul className="settings-search-list">
            {group.results.map((result) => (
              <li key={result.entry.id}>
                <button
                  type="button"
                  className="settings-search-result"
                  data-testid={`search-result-${result.entry.id}`}
                  onClick={() => onSelect(result)}
                >
                  <span className="settings-search-result-title">
                    <Highlighted
                      text={result.entry.label}
                      marks={result.labelMarks}
                    />
                    {result.entry.native ? (
                      <Badge size="sm">VS Code settings</Badge>
                    ) : null}
                  </span>
                  <span className="settings-search-result-path">
                    {breadcrumb(result)}
                    {result.entry.key ? (
                      <code className="settings-search-result-key">
                        {result.entry.key}
                      </code>
                    ) : null}
                  </span>
                  {result.entry.description ? (
                    <span className="settings-search-result-description">
                      <Highlighted
                        text={result.entry.description}
                        marks={result.descriptionMarks}
                      />
                    </span>
                  ) : null}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

export function focusSearchInput(
  root: RefObject<HTMLDivElement | null>,
  select = true,
): void {
  const input = root.current?.querySelector("input");
  if (!input) return;
  input.focus();
  if (select) input.select();
}

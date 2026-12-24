import { Badge } from "../../../components/Badge";
import { Button } from "../../../components/Button";
import { Icon } from "../../../components/Icon";
import { IconButton } from "../../../components/IconButton";
import { InlineStatus } from "../../../components/InlineStatus";
import { MenuButton } from "../../../components/Menu";
import { Switch } from "../../../components/Switch";
import { isCodiconName } from "../../../utils/codiconPicker";
import {
  isBuiltInPrompt,
  isPromptEnabled,
  type MoveDirection,
  type QuickPrompt,
} from "../../../../shared/quickPromptsModel";

const EXCERPT_LENGTH = 120;

export const SCOPE_LABEL: Record<QuickPrompt["scope"], string> = {
  document: "Document",
  selection: "Selection",
};

export const SCOPE_WHERE: Record<QuickPrompt["scope"], string> = {
  document: "Appears in the AI menu in the toolbar and runs on the whole note.",
  selection: "Appears in the right-click menu and runs on the selected text.",
};

export function PromptIcon({ icon }: { icon: string }) {
  return isCodiconName(icon) ? (
    <Icon name={icon} size={16} />
  ) : (
    <span aria-hidden="true">{icon}</span>
  );
}

export interface QuickPromptCardProps {
  prompt: QuickPrompt;
  canMoveUp: boolean;
  canMoveDown: boolean;
  /** Shown briefly after this prompt was saved. */
  saved?: boolean;
  editing?: boolean;
  onToggleEnabled: (enabled: boolean) => void;
  onMove: (direction: MoveDirection) => void;
  onEdit: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
}

export function QuickPromptCard({
  prompt,
  canMoveUp,
  canMoveDown,
  saved,
  editing,
  onToggleEnabled,
  onMove,
  onEdit,
  onDuplicate,
  onDelete,
}: QuickPromptCardProps) {
  const enabled = isPromptEnabled(prompt);
  const excerpt =
    prompt.prompt.length > EXCERPT_LENGTH
      ? `${prompt.prompt.slice(0, EXCERPT_LENGTH)}\u2026`
      : prompt.prompt;
  return (
    <div
      className="ui-quick-prompt"
      data-testid="quick-prompt-card"
      data-name={prompt.name}
      data-disabled={enabled ? undefined : "true"}
    >
      <span className="ui-quick-prompt-icon">
        <PromptIcon icon={prompt.icon} />
      </span>
      <div className="ui-quick-prompt-body">
        <div className="ui-quick-prompt-title">
          <span className="ui-quick-prompt-name">{prompt.name}</span>
          <Badge
            size="sm"
            variant={isBuiltInPrompt(prompt) ? "info" : "neutral"}
          >
            {isBuiltInPrompt(prompt) ? "Built-in" : "Custom"}
          </Badge>
          <Badge size="sm">{SCOPE_LABEL[prompt.scope]}</Badge>
          {enabled ? null : (
            <Badge size="sm" variant="warning">
              Hidden
            </Badge>
          )}
          {saved ? <InlineStatus state="saved" /> : null}
        </div>
        <div className="ui-quick-prompt-excerpt" title={prompt.prompt}>
          {excerpt}
        </div>
      </div>
      <div className="ui-quick-prompt-actions">
        <Switch
          size="sm"
          checked={enabled}
          aria-label={`Show ${prompt.name} in menus`}
          onChange={(e) => onToggleEnabled(e.target.checked)}
        />
        <IconButton
          icon="arrow-up"
          size="sm"
          label={`Move ${prompt.name} up`}
          disabled={!canMoveUp}
          onClick={() => onMove("up")}
        />
        <IconButton
          icon="arrow-down"
          size="sm"
          label={`Move ${prompt.name} down`}
          disabled={!canMoveDown}
          onClick={() => onMove("down")}
        />
        <Button
          variant="ghost"
          size="sm"
          pressed={editing}
          aria-label={`Edit ${prompt.name}`}
          onClick={onEdit}
        >
          Edit
        </Button>
        <MenuButton
          label={`More actions for ${prompt.name}`}
          items={[
            {
              type: "item",
              id: "duplicate",
              label: "Duplicate",
              icon: "copy",
              onSelect: onDuplicate,
            },
            {
              type: "item",
              id: "delete",
              label: "Delete\u2026",
              icon: "trash",
              danger: true,
              onSelect: onDelete,
            },
          ]}
        />
      </div>
    </div>
  );
}

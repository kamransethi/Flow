import { iconModel, type IconSize } from "../core/uiButtonModel";

export interface IconProps {
  /** Codicon name, or a name from the gap set in icons/gapIcons.ts. */
  name: string;
  size?: IconSize;
  className?: string;
}

export function Icon({ name, size = 16, className }: IconProps) {
  const model = iconModel(name, size);
  const cls = className ? `${model.className} ${className}` : model.className;
  if (model.kind === "codicon") {
    return <span className={cls} aria-hidden="true" />;
  }
  return (
    <svg
      className={cls}
      width={model.attrs.width}
      height={model.attrs.height}
      viewBox={model.attrs.viewBox}
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
      // Static, trusted markup from the gap icon registry.
      dangerouslySetInnerHTML={{ __html: model.body }}
    />
  );
}

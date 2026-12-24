import { useEffect, useRef } from "react";
import { createFlowStatusbar } from "../shared/flowStatusbar";

/**
 * React mount for the shared Flow status bar. The DOM builder owns the
 * markup; this wrapper only mounts/destroys it inside React panel shells.
 */
export function FlowStatusbar({
  fixed,
  label,
}: {
  fixed?: boolean;
  label?: string;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const controller = createFlowStatusbar({ fixed, label });
    host.replaceChildren(controller.el);
    return () => {
      controller.destroy();
      host.replaceChildren();
    };
  }, [fixed, label]);
  return <div className="flow-statusbar-slot" ref={hostRef} />;
}

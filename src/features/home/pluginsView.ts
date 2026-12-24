/**
 * pluginsView.ts — rows of the Flow sidebar's Plugins view (spec 125, review
 * 6.5): each installed plugin with its install state, and its commands as
 * children. Install and Refresh are the header actions.
 */

import type { PluginInstallState } from "../plugins/pythonEnv";
import type { ExternalPlugin } from "../plugins/registry";
import type { HomeNode } from "./homeTree";

/** Installs every plugin; it reports progress on this view (plugins/index.ts). */
export const INSTALL_PLUGINS_COMMAND = "flow.plugins.installAllPlugins";

export interface PluginsViewOptions {
  /** An install started from this view is running. */
  installing?: boolean;
}

function commandNodes(plugin: ExternalPlugin): HomeNode[] {
  return plugin.manifest.commands.map((cmd) => {
    const where = cmd.paletteOnly
      ? "Command Palette"
      : (cmd.whenExtensions ?? []).join(", ") || "Explorer";
    return {
      id: `plugins.${plugin.manifest.id}.${cmd.id}`,
      label: cmd.title,
      description: where,
      tooltip: cmd.paletteOnly
        ? `Run from the Command Palette: ${cmd.title}`
        : `Right-click a ${where} file in the Explorer → Flow → ${cmd.title}`,
      icon: "symbol-event",
      ...(cmd.paletteOnly
        ? {
            command: {
              command: "flow.plugins.runCommand",
              title: "Run plugin command…",
            },
          }
        : {}),
    };
  });
}

export function buildPluginNodes(
  plugins: readonly ExternalPlugin[],
  readInstallState: (plugin: ExternalPlugin) => PluginInstallState | undefined,
  options: PluginsViewOptions = {},
): HomeNode[] {
  return plugins.map((plugin) => {
    const { id, displayName, runtime } = plugin.manifest;
    const source = plugin.source === "bundled" ? "Bundled" : "External";
    const children = commandNodes(plugin);
    const base = {
      id: `plugins.${id}`,
      label: displayName,
      tooltip: `${displayName} (${id}) · ${source} · ${runtime}`,
      contextValue: "plugins.plugin",
      expanded: true,
    };
    if (runtime !== "python") {
      return { ...base, description: "Ready", icon: "extensions", children };
    }
    const state = readInstallState(plugin);
    if (state) {
      return {
        ...base,
        description: "Installed",
        tooltip: `${base.tooltip} · installed ${new Date(state.installedAt).toLocaleString()}`,
        icon: "extensions",
        children,
      };
    }
    if (options.installing) {
      return {
        ...base,
        description: "Installing…",
        icon: "loading~spin",
        children,
      };
    }
    return {
      ...base,
      description: "Not installed",
      icon: "extensions",
      iconColor: "charts.yellow",
      children: [
        {
          id: `plugins.${id}.install`,
          label: "Install dependencies",
          icon: "cloud-download",
          command: {
            command: INSTALL_PLUGINS_COMMAND,
            title: "Install or update all plugins",
          },
        },
        ...children,
      ],
    };
  });
}

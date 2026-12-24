/** Import-cycle check (replaces the custom Tarjan pass in lint-architecture.js). */
module.exports = {
  forbidden: [
    {
      name: "no-circular",
      severity: "error",
      from: {},
      to: { circular: true },
    },
    {
      name: "shared-boundary",
      severity: "error",
      from: { path: "^src/shared/" },
      to: { path: "^src/(editor|features|webview|core|services)/" },
    },
    {
      name: "webview-boundary",
      severity: "error",
      from: { path: "^src/webview/" },
      to: { path: "^src/(editor|features)/", dependencyTypesNot: ["type-only"] },
    },
  ],
  options: {
    doNotFollow: { path: "node_modules" },
    exclude: { path: "(^|/)(__tests__|__mocks__|\\.d\\.ts$)" },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: "tsconfig.json" },
    enhancedResolveOptions: {
      extensions: [".ts", ".tsx", ".js", ".mjs", ".cjs"],
    },
  },
};

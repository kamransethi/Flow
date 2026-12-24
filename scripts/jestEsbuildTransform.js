/**
 * Jest transformer for ESM-only packages that ts-jest cannot compile to
 * CommonJS (@ironcalc/wasm-xlsx uses `import.meta.url`, which TypeScript
 * refuses to emit as CommonJS). esbuild is what the production extension
 * bundle uses, so tests load the package the same way it ships.
 */
const { transformSync } = require('esbuild');

module.exports = {
  process(source, filename) {
    const { code } = transformSync(source, {
      loader: 'js',
      format: 'cjs',
      sourcefile: filename,
      // Only reached when the wasm is not passed in explicitly; the host always passes the bytes.
      define: { 'import.meta.url': '"file:///ironcalc-wasm-xlsx/"' },
    });
    return { code };
  },
};

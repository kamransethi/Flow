# Security Policy

## Supported Versions


| Version                          | Supported |
| -------------------------------- | --------- |
| Latest 2026 calendar release     | ✅         |
| Older calendar releases          | ❌         |


## Reporting a Vulnerability

**Do not open a public GitHub issue for security vulnerabilities.**

Report security vulnerabilities by opening a confidential security advisory in the [Flow GitHub repository](https://github.com/kamransethi/Flow/security/advisories/new). For non-sensitive security questions, contact the maintainers through [GitHub Discussions](https://github.com/kamransethi/Flow/discussions).

Please include:

- A clear description of the vulnerability
- Steps to reproduce
- Potential impact assessment
- Any suggested remediation (optional)

We aim to acknowledge reports within **2 business days** and provide a resolution timeline within **5 business days**.

## Security Model

Flow runs as a VS Code extension. Its security boundaries are:

### Extension Host (Node.js)

- Reads and writes markdown files from the user's workspace only
- Executes external processes (`git`, `pandoc`, `chrome`) using argument arrays — **no shell string interpolation**
- Validates all file paths against workspace roots before reading or writing
- Custom prompts file (`customPromptsFile`) must have a `.json` extension and is canonicalized with `path.resolve` before use

### Webview (Browser Context)

- Runs with a strict Content Security Policy (CSP):
  - `script-src`: `'nonce-...'` and `'wasm-unsafe-eval'` only (no `'unsafe-eval'`)
  - `connect-src`: `localhost:*` for Ollama, `vscode-webview-resource:` for local assets
  - `img-src`: local workspace resources and `data:` URIs only
- `localResourceRoots` restricted to the workspace folder and `os.tmpdir()` for untitled files
- All messages between the webview and extension host are validated by type before processing

### AI / LLM Providers

- GitHub Copilot: uses the VS Code `vscode.lm` API — no credentials handled by this extension
- Ollama: communicates with a locally running server (`localhost:11434` by default) — no data leaves the machine
- OAuth `Authorization` headers are stripped when following HTTP redirects that cross origins

### Network

- Auto-update checks query the GitHub Releases API of `kamransethi/Flow` only
- No telemetry or analytics are collected by this extension

## Known Security Improvements (Recent)

- Removed `'unsafe-eval'` from CSP `script-src`
- Fixed shell injection risk in `git check-ignore` calls (replaced `execSync` string templates with `spawnSync` arg arrays)
- Restricted `localResourceRoots` for untitled files from `os.homedir()` to `os.tmpdir()`
- Strip OAuth `Authorization` header on cross-origin HTTP redirects
- Validated `customPromptsFile` path and extension before reading
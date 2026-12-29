#!/usr/bin/env bash
# Flow diagram tools installer — macOS / Linux (Homebrew)
# Installs the native CLI tools Flow agent workflows can use for
# diagram rendering and exports: D2, Graphviz, Excalidraw CLI, Mermaid CLI.
# Idempotent: tools already present are reported, not reinstalled.
# No sudo. Requires Homebrew (https://brew.sh).
#
# Usage:
#   curl -fsSL https://kamransethi.github.io/Flow/install-tools.sh | bash
#   bash install-tools.sh --dry-run       # show what would happen
#   bash install-tools.sh --with-office   # also install LibreOffice (PPT fidelity checks, large)
set -u

DRY_RUN=0
WITH_OFFICE=0
for arg in "$@"; do
  case "$arg" in
    --dry-run) DRY_RUN=1 ;;
    --with-office) WITH_OFFICE=1 ;;
    *) echo "Unknown option: $arg" >&2; exit 2 ;;
  esac
done

FAILED=()

run() {
  echo "+ $*"
  if [ "$DRY_RUN" -eq 0 ]; then
    "$@" || FAILED+=("$*")
  fi
}

have() { command -v "$1" >/dev/null 2>&1; }

# Prefer an existing Chrome/Edge install; mmdc and the Excalidraw CLI drive one.
have_browser() {
  have google-chrome || have google-chrome-stable || have chromium || have chromium-browser \
    || have microsoft-edge || have microsoft-edge-stable \
    || [ -d "/Applications/Google Chrome.app" ] || [ -d "/Applications/Microsoft Edge.app" ]
}

tool_version() {
  case "$1" in
    dot) "$1" -V 2>&1 | head -n 1 ;;
    *) "$1" --version 2>&1 | head -n 1 ;;
  esac
}

echo "Flow diagram tools installer ($(uname -s))"
echo "-----------------------------------"

if ! have brew; then
  echo "Homebrew not found. Install it first from https://brew.sh then re-run." >&2
  exit 1
fi

# Node 22+ is required by @excalidraw/cli and @mermaid-js/mermaid-cli.
if have node; then
  NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)"
  case "$NODE_MAJOR" in ''|*[!0-9]*) NODE_MAJOR=0 ;; esac
  if [ "$NODE_MAJOR" -lt 22 ]; then
    echo "Node $(node --version) found, but 22+ is required. Upgrading via Homebrew..."
    run brew upgrade node
  else
    echo "node $(node --version) — ok"
  fi
else
  run brew install node
fi

# Native diagram engines.
have d2  || run brew install d2
have dot || run brew install graphviz

# npm CLIs (global prefix is user-writable with Homebrew Node). In a dry run
# npm may not exist yet because the Node step above did not install it.
if have npm || [ "$DRY_RUN" -eq 1 ]; then
  have excalidraw || run npm install -g @excalidraw/cli
  have mmdc       || run npm install -g @mermaid-js/mermaid-cli
  # mmdc renders through Puppeteer and needs a Chrome. Prefer an
  # existing Chrome/Edge; otherwise fetch the headless shell.
  if ! have_browser; then
    echo "No Chrome/Edge found for Mermaid rendering; installing chrome-headless-shell..."
    run npx -y puppeteer browsers install chrome-headless-shell
  fi
else
  echo "npm not found after Node step; skipping Excalidraw/Mermaid CLIs." >&2
  FAILED+=("npm missing")
fi

if [ "$WITH_OFFICE" -eq 1 ]; then
  if [ "$(uname -s)" = "Darwin" ]; then
    [ -d "/Applications/LibreOffice.app" ] || run brew install --cask libreoffice
  else
    have soffice || echo "On Linux install LibreOffice via your distro: sudo apt install libreoffice"
  fi
fi

echo
echo "Installed versions:"
for tool in node d2 dot excalidraw mmdc; do
  if have "$tool"; then
    printf "  %-12s %s\n" "$tool" "$(tool_version "$tool")"
  else
    printf "  %-12s MISSING\n" "$tool"
  fi
done

if [ -n "${FAILED[*]:-}" ]; then
  echo
  echo "Some steps failed:"
  printf "  %s\n" "${FAILED[@]}"
  echo "Re-run the installer, or install the failed tool manually, then open Flow: Open settings and check Doctor."
  exit 1
fi

echo
echo "Done. Open a new terminal so PATH updates apply, then open Flow: Open settings and check Doctor."

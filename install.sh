#!/usr/bin/env bash
# Installs Flow into VS Code.
# Always pulls the latest published .vsix — this script never needs to change
# when a new version ships.
#
# Usage: curl -fsSL https://kamransethi.github.io/Flow/install.sh | bash
set -euo pipefail

BASE_URL="https://kamransethi.github.io/Flow"
VSIX_URL="$BASE_URL/downloads/latest.vsix"
TMP_VSIX="$(mktemp "${TMPDIR:-/tmp}/flow-editor.XXXXXX").vsix"
# Where macOS app bundles are searched when the CLI isn't on PATH.
APP_DIRS="${FLOW_INSTALL_APP_DIRS:-/Applications $HOME/Applications}"

echo "Downloading Flow..."
curl -fsSL "$VSIX_URL" -o "$TMP_VSIX"

# Prints the path of an editor CLI: on PATH first, then inside the app bundle.
find_cli() {
  local name="$1" bundle="$2" dir
  if command -v "$name" >/dev/null 2>&1; then
    command -v "$name"
    return 0
  fi
  for dir in $APP_DIRS; do
    if [ -x "$dir/$bundle/Contents/Resources/app/bin/$name" ]; then
      echo "$dir/$bundle/Contents/Resources/app/bin/$name"
      return 0
    fi
  done
  return 1
}

installed=false
failed=false

install_into() {
  local label="$1" cli="$2"
  echo "Installing into $label..."
  if "$cli" --install-extension "$TMP_VSIX" --force; then
    installed=true
  else
    echo "Install into $label failed ($cli)." >&2
    failed=true
  fi
}

if cli="$(find_cli code "Visual Studio Code.app")"; then
  install_into "VS Code" "$cli"
fi

if [ "$installed" = false ]; then
  if [ "$failed" = false ]; then
    echo "Could not find VS Code ('code')."
  fi
  echo "Open your editor's Command Palette and run 'Extensions: Install from VSIX', then browse to:"
  echo "  $TMP_VSIX"
  exit 1
fi

rm -f "$TMP_VSIX"
if [ "$failed" = true ]; then
  echo "Install did not complete; see the error above."
  exit 1
fi
echo "Done. Reload your editor(s) to finish."

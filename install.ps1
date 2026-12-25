# Installs Flow into VS Code.
# Always pulls the latest published .vsix - this script never needs to change
# when a new version ships.
#
# Usage: iwr -useb https://kamransethi.github.io/Flow/install.ps1 | iex
$ErrorActionPreference = "Stop"

$baseUrl = "https://kamransethi.github.io/Flow"
$vsixUrl = "$baseUrl/downloads/latest.vsix"
$tmpVsix = Join-Path $env:TEMP "flow-editor.vsix"

Write-Host "Downloading Flow..."
Invoke-WebRequest -Uri $vsixUrl -OutFile $tmpVsix

# Returns the path of an editor CLI: on PATH first, then the default install dirs.
function Find-Cli($name, $installDir) {
  $cmd = Get-Command "$name.cmd" -ErrorAction SilentlyContinue
  if ($cmd) { return $cmd.Source }
  foreach ($root in @($env:LOCALAPPDATA, $env:ProgramFiles)) {
    if (-not $root) { continue }
    $candidate = Join-Path $root (Join-Path $installDir "bin\$name.cmd")
    if (Test-Path $candidate) { return $candidate }
  }
  return $null
}

$installed = $false
$failed = $false

function Install-Into($label, $cli) {
  Write-Host "Installing into $label..."
  & $cli --install-extension $tmpVsix --force
  if ($LASTEXITCODE -eq 0) {
    $script:installed = $true
  } else {
    Write-Host "Install into $label failed ($cli)."
    $script:failed = $true
  }
}

$code = Find-Cli "code" "Programs\Microsoft VS Code"
if (-not $code) { $code = Find-Cli "code" "Microsoft VS Code" }
if ($code) { Install-Into "VS Code" $code }

if (-not $installed) {
  if (-not $failed) {
    Write-Host "Could not find VS Code ('code')."
  }
  Write-Host "Open your editor's Command Palette and run 'Extensions: Install from VSIX', then browse to:"
  Write-Host "  $tmpVsix"
  exit 1
}

Remove-Item $tmpVsix -Force
if ($failed) {
  Write-Host "Install did not complete; see the error above."
  exit 1
}
Write-Host "Done. Reload your editor(s) to finish."

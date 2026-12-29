# Flow diagram tools installer — Windows (PowerShell)
# Installs the native CLI tools Flow agent workflows can use for
# diagram rendering and exports: D2, Graphviz, Excalidraw CLI, Mermaid CLI.
# Idempotent: tools already present are reported, not reinstalled.
# User-scope installs where the package supports it; Node.js LTS and
# Graphviz winget packages are machine-scope and may prompt for admin.
# Requires winget (App Installer from the Microsoft Store).
#
# Usage:
#   irm https://kamransethi.github.io/Flow/install-tools.ps1 | iex
#   .\install-tools.ps1 -DryRun        # show what would happen
#   .\install-tools.ps1 -WithOffice    # also install LibreOffice (PPT fidelity checks, large)
param(
    [switch]$DryRun,
    [switch]$WithOffice
)

$Failed = @()

function Invoke-Step {
    param([string]$Label, [scriptblock]$Action)
    Write-Host "+ $Label"
    if (-not $DryRun) {
        & $Action
        if ($LASTEXITCODE -ne 0) { $script:Failed += $Label }
    }
}

function Test-Tool { param([string]$Name) [bool](Get-Command $Name -ErrorAction SilentlyContinue) }

function Update-PathFromRegistry {
    $machine = [Environment]::GetEnvironmentVariable("Path", "Machine")
    $user    = [Environment]::GetEnvironmentVariable("Path", "User")
    # Append to the current session PATH instead of replacing it, so terminal
    # or profile entries added outside the registry survive.
    $parts = @($machine, $user, $env:Path) | Where-Object { $_ }
    $env:Path = $parts -join ";"
}

Write-Host "Flow diagram tools installer (Windows)"
Write-Host "--------------------------------------"

if (-not (Test-Tool winget)) {
    Write-Error "winget not found. Install App Installer from the Microsoft Store, then re-run."
    exit 1
}

# Node 22+ is required by @excalidraw/cli and @mermaid-js/mermaid-cli.
$nodeOk = $false
if (Test-Tool node) {
    $nodeMajor = (& node -p "process.versions.node.split('.')[0]" 2>$null | Out-String).Trim()
    $major = 0
    [void][int]::TryParse($nodeMajor, [ref]$major)
    if ($major -ge 22) { $nodeOk = $true; Write-Host "node $(node --version) - ok" }
}
if (-not $nodeOk) {
    Invoke-Step "winget install OpenJS.NodeJS.LTS" {
        winget install --id OpenJS.NodeJS.LTS -e --silent --accept-package-agreements --accept-source-agreements
    }
    Update-PathFromRegistry
}

# Native diagram engines. D2 ships a user-scope MSI; Graphviz is
# machine-scope in winget and may prompt for admin.
if (-not (Test-Tool d2)) {
    Invoke-Step "winget install Terrastruct.D2 (user scope)" {
        winget install --id Terrastruct.D2 -e --scope user --silent --accept-package-agreements --accept-source-agreements
    }
}
if (-not (Test-Tool dot)) {
    Invoke-Step "winget install Graphviz.Graphviz" {
        winget install --id Graphviz.Graphviz -e --silent --accept-package-agreements --accept-source-agreements
    }
}
Update-PathFromRegistry

# npm CLIs (default global prefix %APPDATA%\npm is user-writable). In a dry
# run npm may not exist yet because the Node step above did not install it.
if ((Test-Tool npm) -or $DryRun) {
    if (-not (Test-Tool excalidraw)) {
        Invoke-Step "npm install -g @excalidraw/cli" { npm install -g @excalidraw/cli }
    }
    if (-not (Test-Tool mmdc)) {
        Invoke-Step "npm install -g @mermaid-js/mermaid-cli" { npm install -g @mermaid-js/mermaid-cli }
    }
    # mmdc renders through Puppeteer and needs a Chrome. Prefer an
    # existing Chrome/Edge; otherwise fetch the headless shell.
    $chrome = "$env:ProgramFiles\Google\Chrome\Application\chrome.exe"
    $chromeUser = "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe"
    $edge   = "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe"
    if (-not (Test-Path $chrome) -and -not (Test-Path $chromeUser) -and -not (Test-Path $edge)) {
        Invoke-Step "npx puppeteer browsers install chrome-headless-shell" {
            npx -y puppeteer browsers install chrome-headless-shell
        }
    }
} else {
    Write-Warning "npm not found after Node step; skipping Excalidraw/Mermaid CLIs. Open a new terminal and re-run."
    $Failed += "npm missing"
}

if ($WithOffice) {
    Invoke-Step "winget install TheDocumentFoundation.LibreOffice" {
        winget install --id TheDocumentFoundation.LibreOffice -e --silent --accept-package-agreements --accept-source-agreements
    }
}

Update-PathFromRegistry
Write-Host ""
Write-Host "Installed versions:"
foreach ($tool in @("node", "d2", "dot", "excalidraw", "mmdc")) {
    if (Test-Tool $tool) {
        $version = if ($tool -eq "dot") {
            (& $tool -V 2>&1 | ForEach-Object { $_.ToString() } | Select-Object -First 1)
        } else {
            (& $tool --version 2>&1 | ForEach-Object { $_.ToString() } | Select-Object -First 1)
        }
        Write-Host ("  {0,-12} {1}" -f $tool, $version)
    } else {
        Write-Host ("  {0,-12} MISSING" -f $tool)
    }
}

if ($Failed.Count -gt 0) {
    Write-Host ""
    Write-Host "Some steps failed:"
    $Failed | ForEach-Object { Write-Host "  $_" }
    Write-Host "Re-run the installer in a new terminal, or install the failed tool manually, then open Flow: Open settings and check Doctor."
    exit 1
}

Write-Host ""
Write-Host "Done. Open a new terminal so PATH updates apply, then open Flow: Open settings and check Doctor."

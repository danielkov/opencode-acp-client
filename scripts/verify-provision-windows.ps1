# Private Windows installer for the vendor-backed agents.
# Used by the fresh verifier so install.ps1 does not have to run through a POSIX shell.
param([Parameter(Mandatory=$true)][string]$Prefix)
$ErrorActionPreference = "Stop"
New-Item -ItemType Directory -Force -Path $Prefix | Out-Null
$tmp = Join-Path $env:TEMP "oac-verify-installers"
New-Item -ItemType Directory -Force -Path $tmp | Out-Null

function Fetch([string]$url, [string]$path) {
  if (!(Test-Path $path)) { Invoke-WebRequest -Uri $url -OutFile $path -UseBasicParsing }
}

# Kimi Code
Fetch "https://code.kimi.com/kimi-code/install.ps1" (Join-Path $tmp "kimi-install.ps1")
$env:KIMI_INSTALL_DIR = Join-Path $Prefix "kimi\bin"
& (Join-Path $tmp "kimi-install.ps1")

# Antigravity
Fetch "https://antigravity.google/cli/install.ps1" (Join-Path $tmp "agy-install.ps1")
& (Join-Path $tmp "agy-install.ps1") --dir (Join-Path $Prefix "antigravity")

# Qoder (CN)
Fetch "https://qoder.cn/install.ps1" (Join-Path $tmp "qoder-install.ps1")
& (Join-Path $tmp "qoder-install.ps1")

# Kiro (MSI installs user-scoped under LOCALAPPDATA; keep the installer path visible to the
# fresh runner rather than requiring a global command).
Fetch "https://cli.kiro.dev/install.ps1" (Join-Path $tmp "kiro-install.ps1")
& (Join-Path $tmp "kiro-install.ps1")

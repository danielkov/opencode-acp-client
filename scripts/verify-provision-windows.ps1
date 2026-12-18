# Private Windows installer for the vendor-backed agents.
# Used by verify-provision.sh on win32 so install.ps1 does not run through a POSIX shell.
param(
  [Parameter(Mandatory=$true)][string]$Prefix,
  [string[]]$Agents = @("kimi","agy","qoder","kiro")
)
$ErrorActionPreference = "Stop"
New-Item -ItemType Directory -Force -Path $Prefix | Out-Null
$tmp = Join-Path $env:TEMP "oac-verify-installers"
New-Item -ItemType Directory -Force -Path $tmp | Out-Null
$wanted = @{}
foreach ($a in ($Agents -join ",").Split(",")) {
  $name = $a.Trim().ToLowerInvariant()
  if ($name) { $wanted[$name] = $true }
}

function Fetch([string]$url, [string]$path) {
  if (!(Test-Path $path)) { Invoke-WebRequest -Uri $url -OutFile $path -UseBasicParsing }
}

if ($wanted.ContainsKey("kimi")) {
  Fetch "https://code.kimi.com/kimi-code/install.ps1" (Join-Path $tmp "kimi-install.ps1")
  $env:KIMI_INSTALL_DIR = Join-Path $Prefix "kimi\bin"
  $env:KIMI_CODE_HOME = Join-Path $Prefix "kimi\home"
  & (Join-Path $tmp "kimi-install.ps1")
  if ($LASTEXITCODE -and $LASTEXITCODE -ne 0) { throw "kimi installer failed (exit $LASTEXITCODE)" }
}

if ($wanted.ContainsKey("agy")) {
  Fetch "https://antigravity.google/cli/install.ps1" (Join-Path $tmp "agy-install.ps1")
  & (Join-Path $tmp "agy-install.ps1") --dir (Join-Path $Prefix "antigravity")
  if ($LASTEXITCODE -and $LASTEXITCODE -ne 0) { throw "agy installer failed (exit $LASTEXITCODE)" }
}

if ($wanted.ContainsKey("qoder")) {
  Fetch "https://qoder.cn/install.ps1" (Join-Path $tmp "qoder-install.ps1")
  $oldUser = $env:USERPROFILE
  $oldHome = $env:HOME
  try {
    $env:USERPROFILE = Join-Path $Prefix "qoder\home"
    $env:HOME = $env:USERPROFILE
    New-Item -ItemType Directory -Force -Path $env:USERPROFILE | Out-Null
    & (Join-Path $tmp "qoder-install.ps1")
    if ($LASTEXITCODE -and $LASTEXITCODE -ne 0) { throw "qoder installer failed (exit $LASTEXITCODE)" }
  } finally {
    $env:USERPROFILE = $oldUser
    $env:HOME = $oldHome
  }
}

if ($wanted.ContainsKey("kiro")) {
  Fetch "https://cli.kiro.dev/install.ps1" (Join-Path $tmp "kiro-install.ps1")
  & (Join-Path $tmp "kiro-install.ps1")
  if ($LASTEXITCODE -and $LASTEXITCODE -ne 0) { throw "kiro installer failed (exit $LASTEXITCODE)" }
}

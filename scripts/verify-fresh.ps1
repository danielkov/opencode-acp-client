# Fresh, isolated Windows entry point for the 13-agent verification.
#
# It mirrors scripts/verify-fresh.sh: install the latest agents into a fresh cache/prefix,
# copy templates from scripts/configs into a private HOME, then run the real-agent matrix.
# All secrets stay in scripts/local/agents.env, which is ignored by git.
param(
  [string]$Platforms = "windows",
  [string]$Agents = "claude,codex,qwen,dsh,gemini,copilot,pi,kimi,agy,qoder,kiro,hermes"
)
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$stamp = Get-Date -Format "yyyyMMdd-HHmmss"
$cache = Join-Path $env:USERPROFILE ".cache\oac-verify"
$run = Join-Path $cache ("run-fresh-" + $stamp)
$prefix = Join-Path $run "run\toolchain-1"
$homeDir = Join-Path $run "run\home"
New-Item -ItemType Directory -Force -Path $prefix,$homeDir | Out-Null

# The bash entry remains the single source of truth for installation/configuration; Git Bash is
# the shell the repository already requires for its e2e suites.
$bash = "C:\Program Files\Git\bin\bash.exe"
if (!(Test-Path $bash)) { throw "Git Bash is required: $bash" }
$env:OAC_VERIFY_CACHE = Join-Path $run "cache"
$env:OAC_VERIFY_RUN = Join-Path $run "run"
$env:OAC_VERIFY_OPENCODE_VERSION = "latest"
$env:OAC_VERIFY_AGENTS = $Agents
$env:OAC_VERIFY_INSTALLER_AGENTS = "kimi,agy,qoder,kiro,hermes"
$env:OAC_VERIFY_ALLOW_GLOBAL = "0"
$env:HOME = $homeDir
$log = Join-Path $run "attempt-1.log"
& $bash -lc "cd '$($root.Replace('\\','/'))' && bash scripts/verify-fresh.sh" *> $log
$code = $LASTEXITCODE
if ($code -ne 0) {
  Get-Content $log -Tail 40
  throw "fresh verification failed (exit $code); run dir: $run"
}
Write-Host "fresh verification passed (run dir: $run)"

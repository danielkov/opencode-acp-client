#!/usr/bin/env bash
#
# Emit the newest stable release tag for one supported agent project.
#
#   bash scripts/check-agent-releases.sh claude
#   FEED_URL=https://github.com/agentclientprotocol/claude-agent-acp/releases.atom \
#     bash scripts/check-agent-releases.sh claude --tag
#
# Used by .github/workflows/agent-release.yml to notice when an upstream ACP agent ships a
# release and to run the real-agent matrix for that agent only. Most agents use their
# GitHub releases atom feed; Qoder uses its public CN manifest. Vendors without a supported
# public release feed are intentionally reported as unsupported rather than guessed.
set -uo pipefail

agent="${1:-}"
mode="${2:-tag}"
[ -n "$agent" ] || { echo "usage: $0 <agent> [--tag]" >&2; exit 2; }

if [ "$agent" = "all" ]; then
  for item in opencode claude codex qwen dsh copilot pi kimi hermes qoder; do
    tag="$("$0" "$item" "$mode" 2>/dev/null || true)"
    printf '%-9s %s\n' "$item" "${tag:-<no supported public release feed>}"
  done
  exit 0
fi

case "$agent" in
  claude)  feed="${FEED_URL:-https://github.com/agentclientprotocol/claude-agent-acp/releases.atom}" ;;
  codex)   feed="${FEED_URL:-https://github.com/agentclientprotocol/codex-acp/releases.atom}" ;;
  qwen)    feed="${FEED_URL:-https://github.com/QwenLM/qwen-code/releases.atom}" ;;
  dsh)     feed="${FEED_URL:-https://github.com/deepseek-ai/deepseek-harness/releases.atom}" ;;
  gemini)  feed="${FEED_URL:-https://github.com/google-gemini/gemini-cli/releases.atom}" ;;
  copilot) feed="${FEED_URL:-https://github.com/github/copilot-cli/releases.atom}" ;;
  pi)      feed="${FEED_URL:-https://github.com/svkozak/pi-acp/releases.atom}" ;;
  kimi)    feed="${FEED_URL:-https://github.com/MoonshotAI/kimi-code/releases.atom}" ;;
  hermes)  feed="${FEED_URL:-https://github.com/NousResearch/hermes-agent/releases.atom}" ;;
  opencode) feed="${FEED_URL:-https://github.com/anomalyco/opencode/releases.atom}" ;;
  agy|kiro)
    echo "agent '$agent' has no supported public GitHub release feed; use workflow_dispatch" >&2
    exit 3 ;;
  qoder)
    manifest="${QODER_MANIFEST_URL:-https://static.qoder.com.cn/qoder-cli-cn/channels/manifest.json}"
    body="$(curl -fsSL --max-time 30 "$manifest")" || { echo "could not fetch $manifest" >&2; exit 1; }
    latest="$(printf '%s' "$body" | python3 -c 'import json,sys; print(json.load(sys.stdin).get("latest",""))' 2>/dev/null)"
    [ -n "$latest" ] || { echo "no latest version in $manifest" >&2; exit 1; }
    case "$latest" in *-canary*|*-nightly*|*-preview*|*-alpha*|*-beta*|*-rc*) echo "latest Qoder release is a prerelease ($latest)" >&2; exit 1 ;; esac
    printf 'v%s\n' "${latest#v}"; exit 0 ;;
  *) echo "unknown agent '$agent'" >&2; exit 2 ;;
esac

page="$(curl -fsSL --max-time 30 "$feed")" || { echo "could not fetch $feed" >&2; exit 1; }
# GitHub's atom entries carry the release tag in their entry link; the entry title is often
# human prose ("Release v0.30.5", "Hermes Agent v1.0.6", nightly canaries). Prefer the first
# stable-looking tag from entry links, and fall back to stripping a title's common prefixes.
decode_tag() { printf '%s' "$1" | python3 -c 'import sys,urllib.parse; print(urllib.parse.unquote(sys.stdin.read().strip()))'; }
# Read only the links, decode percent-encoded scoped npm tags (e.g. %40moonshot-ai%2Fkimi-code%402.10.1),
# and select the first stable release. Vendor tags often carry a project prefix and an npm `@version`
# suffix; keep the complete tag so the next run's state comparison is exact.
tag="$(printf '%s' "$page" | grep -oE 'releases/tag/[^"< &]+' | sed 's#releases/tag/##' \
  | while IFS= read -r raw; do
      decoded="$(decode_tag "$raw")"
      case "$decoded" in
        kimi-code-desktop@*|kimi-code-desktop-*|opencode-native*|process-daemon*) continue ;;
      esac
      if [ "$agent" = dsh ] && case "$decoded" in dsh-v*rc*) true ;; *) false ;; esac; then
        printf '%s\n' "$decoded"; exit 0
      fi
      # Select a stable release. Hyphens are allowed in ordinary version strings (e.g.
      # copilot's 1.0.129-1); only explicit prerelease channels are skipped.
      case "$decoded" in *-canary*|*-nightly*|*-preview*|*-alpha*|*-beta*|*-rc*) continue ;; esac
      printf '%s\n' "$decoded"; exit 0
    done)"
if [ -z "$tag" ]; then
  tag="$(printf '%s' "$page" | grep -oE '<title>[^<]+' | sed -n '2p' | sed 's/<title>//; s/^Release v//; s/^Hermes Agent v//; s/^v//' \
    | while IFS= read -r value; do case "$value" in *-canary*|*-nightly*|*-preview*|*-alpha*|*-beta*|*-rc*) continue ;; esac; printf '%s\n' "$value"; exit 0; done)"
fi
[ -n "$tag" ] || { echo "no stable release tag found in $feed" >&2; exit 1; }
printf '%s\n' "$tag"

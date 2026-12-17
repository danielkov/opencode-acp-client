#!/usr/bin/env bash
#
# Run real-agent verification locally for one agent or all supported agents.
#
#   bash scripts/verify-real-agents.sh claude
#   bash scripts/verify-real-agents.sh all
#   bash scripts/verify-real-agents.sh claude,codex
#
# This is the local entry point for the same matrix used by GitHub Actions. It uses the
# private fresh toolchain and the ignored scripts/local/agents.env provider profile; it never
# falls back to globally installed agent binaries. The default provider profile is DeepSeek's
# official OpenAI-compatible API; credentials belong only in scripts/local/agents.env.
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT" || exit 1

ALL_AGENTS="claude,codex,qwen,dsh,gemini,copilot,pi,kimi,agy,qoder,kiro,hermes,opencode"
SELECTION="${1:-${AGENTS:-all}}"
SELECTION="${SELECTION// /,}"

case "$SELECTION" in
  all|ALL|'*') AGENTS_LIST="$ALL_AGENTS" ;;
  *)
    AGENTS_LIST=""
    for agent in ${SELECTION//,/ }; do
      case ",$ALL_AGENTS," in
        *",$agent,"*) AGENTS_LIST="${AGENTS_LIST:+$AGENTS_LIST,}$agent" ;;
        *) echo "✗ unknown agent '$agent' (supported: $ALL_AGENTS)" >&2; exit 2 ;;
      esac
    done
    [ -n "$AGENTS_LIST" ] || { echo "✗ no agent selected" >&2; exit 2; }
    ;;
esac

if [ -f "$ROOT/scripts/local/agents.env" ]; then
  set -a
  # shellcheck disable=SC1090
  . "$ROOT/scripts/local/agents.env"
  set +a
elif [ -f "$ROOT/scripts/configs/deepseek.env" ]; then
  set -a
  # shellcheck disable=SC1090
  . "$ROOT/scripts/configs/deepseek.env"
  set +a
fi

# A selected subset must be the complete fresh matrix, not a silent single-agent run.
export OAC_VERIFY_AGENTS="$AGENTS_LIST"
export OAC_VERIFY_INSTALLER_AGENTS="${OAC_VERIFY_INSTALLER_AGENTS:-kimi,agy,qoder,kiro,hermes}"
export OAC_VERIFY_ALLOW_GLOBAL=0
export OAC_VERIFY_OPENCODE_VERSION="${OAC_VERIFY_OPENCODE_VERSION:-latest}"
export OAC_VERIFY_ATTEMPTS="${OAC_VERIFY_ATTEMPTS:-3}"
export OAC_VERIFY_EXPECTED_AGENTS="${OAC_VERIFY_EXPECTED_AGENTS:-$AGENTS_LIST}"

bash "$ROOT/scripts/verify-fresh.sh" "${OAC_VERIFY_PLATFORMS:-mac,linux,windows}" "$AGENTS_LIST"

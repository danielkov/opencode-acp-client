#!/usr/bin/env bash
#
# ACP v2 (Preview) real-TUI acceptance: the same modes that exercise the v2 surface
# the bridge can currently honour, driven through the real opencode TUI and the v2
# proxy around the v1 fixture.
#
#   OPENCODE_BIN=/path/to/opencode bash scripts/e2e-acp-v2-tui.sh
#   MODES="plan todo restore-tab" ...            # a focused run
#
# Each mode keeps its own v1 assertions. Modes that need a v2 feature not implemented
# (notably subagent/background and an agent-owned terminal) are deliberately not here.
set -uo pipefail
REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
MODES="${MODES:-history plan todo permission form cancel restore-tab restore-turn rich-tools variant subagent cd patrol standalone service-restart}"
FAILED=0
for mode in $MODES; do
  echo "▸ ACP v2 TUI mode: $mode"
  ACP_V2=1 MODE="$mode" bash "$REPO/scripts/e2e-real-tui.sh" || {
    code=$?
    echo "  ✗ ACP v2 mode '$mode' failed (exit $code)"
    FAILED=1
  }
done
if [ "$FAILED" = "0" ]; then
  echo "✓ ACP v2 real-TUI acceptance passed ($MODES)"
else
  echo "✗ ACP v2 real-TUI acceptance failed"
fi
exit "$FAILED"

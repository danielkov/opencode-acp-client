#!/usr/bin/env bash
# Install a private toolchain into the directory handed by verify-fresh.sh.
# This is deliberately separate from verify-provision.sh: the fresh flow owns every path,
# installs latest versions and throws away the previous attempt rather than reusing a cache.
set -uo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DEST="${1:-}"
[ -n "$DEST" ] || { echo "usage: verify-provision-fresh.sh <run-prefix>" >&2; exit 2; }
mkdir -p "$DEST" "$DEST/bin" "$DEST/config" "$DEST/home"
echo "▸ fresh provision into $DEST"
# The implementation lives beside the historical provisioner; this wrapper pins the fresh
# semantics and makes the cache a per-run path.
OAC_VERIFY_FRESH=1 OAC_VERIFY_INSTALLER_AGENTS="${OAC_VERIFY_INSTALLER_AGENTS:-kimi,agy,qoder,kiro,hermes}" OAC_VERIFY_CACHE="$DEST" OAC_VERIFY_RUN="$DEST/run" \
  bash "$ROOT/scripts/verify-provision.sh" "$@"

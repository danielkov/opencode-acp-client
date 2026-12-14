#!/usr/bin/env bash
# Merge origin/main into the long-lived feat/acp-v2 branch, then run the focused v2 checks.
# Never rebases the published branch. Stops on conflicts and tells you what to resolve.
set -euo pipefail
REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO"
branch="$(git branch --show-current)"
if [ "$branch" != "feat/acp-v2" ]; then
  echo "refusing: current branch is '$branch', expected feat/acp-v2" >&2
  exit 2
fi
git fetch origin main
if git merge-base --is-ancestor origin/main HEAD; then
  echo "feat/acp-v2 already contains origin/main"
else
  echo "merging origin/main into feat/acp-v2…"
  if ! git merge --no-edit origin/main; then
    echo "conflict: resolve it in feat/acp-v2, then re-run this script or the focused tests" >&2
    exit 1
  fi
fi
pnpm typecheck
npx vitest run tests/acp-v2.test.ts tests/acp-v2-server.test.ts tests/acp-v2-schema.test.ts
if [ "${SYNC_FULL:-0}" = "1" ]; then
  pnpm verify
fi
echo "sync complete: $branch"

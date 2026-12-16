# Built-in agent config templates

These templates contain no secrets. `scripts/verify-fresh.sh` substitutes values from
`scripts/local/agents.env` (or a user-supplied file under `scripts/local/configs/`) into a
fresh per-run HOME before the matrix starts.

Required placeholders include `OPENAI_BASE_URL`, `OPENAI_API_KEY`, `PI_PROVIDER`, `PI_MODEL`,
`CODEX_PROVIDER`, `CODEX_MODEL`, `KIMI_MODEL`, `QODER_MODEL` and `HERMES_MODEL`. Model values
may also be set in the local config files.

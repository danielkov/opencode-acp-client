# Built-in agent config templates

These templates contain no secrets. `scripts/verify-fresh.sh` substitutes values from
`scripts/local/agents.env` (or a user-supplied file under `scripts/local/configs/`) into a
fresh per-run HOME before the matrix starts.

Required placeholders include `OPENAI_BASE_URL`, `OPENAI_API_KEY`, `PI_PROVIDER`, `PI_MODEL`,
`CODEX_PROVIDER`, `CODEX_MODEL`, `KIMI_MODEL`, `QODER_MODEL` and `HERMES_MODEL`. Model values
may also be set in the local config files.

## DeepSeek official API profile

`deepseek.env` is the non-secret template for the default real-agent provider
(`https://api.deepseek.com`) and the `deepseek-flash` model. It contains only
placeholder names; `scripts/verify-fresh.sh` loads `scripts/local/agents.env`
before rendering the templates.

The real-agent fresh runner also renders `qwen.settings.json` and the Codex/DeepSeek
`responses` provider settings; per-agent overrides may live under the ignored
`scripts/local/configs/` tree.

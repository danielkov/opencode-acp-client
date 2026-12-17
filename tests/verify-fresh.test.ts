import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(__dirname, '..');
const read = (path: string) => readFileSync(join(root, path), 'utf8');

describe('fresh 13-agent verification harness', () => {
  it('ignores local secrets and keeps them outside tracked templates', () => {
    expect(read('.gitignore')).toContain('scripts/local/');
    const template = read('scripts/configs/pi.models.json');
    expect(template).toContain('{{OPENAI_BASE_URL}}');
    expect(template).not.toContain('sk-');
    expect(template).not.toContain('http://');
  });

  it('supports local one-agent and all-agent real verification', () => {
    expect(existsSync(join(root, 'scripts/verify-real-agents.sh'))).toBe(true);
    const runner = read('scripts/verify-real-agents.sh');
    expect(runner).toContain('all|ALL');
    expect(runner).toContain('OAC_VERIFY_AGENTS="$AGENTS_LIST"');
    expect(read('scripts/check-agent-releases.sh')).toContain('GitHub releases atom');
  });

  it('defaults real-agent provider wiring to the DeepSeek official API', () => {
    const profile = read('scripts/configs/deepseek.env');
    expect(profile).toContain('OPENAI_BASE_URL=https://api.deepseek.com');
    expect(profile).toContain('DEEPSEEK_API_KEY={{OPENAI_API_KEY}}');
    expect(profile).toContain('DEEPSEEK_MODEL=deepseek-v4-pro');
    expect(profile).not.toMatch(/sk-[A-Za-z0-9]+/);
  });

  it('orchestrates a fresh private HOME and all 13 agents', () => {
    const script = read('scripts/verify-fresh.sh');
    expect(script).toContain('claude,codex,qwen,dsh,gemini,copilot,pi,kimi,agy,qoder,kiro,hermes,opencode');
    expect(script).toContain('scripts/local/agents.env');
    expect(script).toContain('export HOME="$OAC_VERIFY_RUN/home"');
    expect(script).toContain('export OAC_VERIFY_ALLOW_GLOBAL=0');
    expect(script).toContain('OAC_VERIFY_OPENCODE_VERSION:-latest');
  });

  it('treats BLOCKED cells as a failed fresh run', () => {
    const script = read('scripts/verify-fresh.sh');
    expect(script).toContain('BLOCKED cells; treating them as failure');
  });

  it('has a Windows PowerShell entry and vendor installer', () => {
    expect(existsSync(join(root, 'scripts/verify-fresh.ps1'))).toBe(true);
    expect(read('scripts/verify-fresh.ps1')).toContain('kimi,agy,qoder,kiro,hermes');
    expect(read('scripts/verify-provision-windows.ps1')).toContain('install.ps1');
  });
});

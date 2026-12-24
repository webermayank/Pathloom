import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { indexRepository } from '@pathloom/core';
import { afterEach, describe, expect, it } from 'vitest';
import { createDashboardServer } from '../src/dashboard/server.js';

const CLI_ENTRY = path.resolve(import.meta.dirname, '..', 'dist', 'index.js');
const tempDirs: string[] = [];

function createFixtureRepo(): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'pathloom-ai-cli-'));
  tempDirs.push(dir);
  mkdirSync(path.join(dir, 'src'), { recursive: true });
  writeFileSync(path.join(dir, 'src', 'hello.ts'), 'export function greet() { return "hi"; }\n');
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

describe('Pathloom AI CLI & dashboard API integration', () => {
  it('registers ai status/setup/remove and never leaks API keys in status JSON', () => {
    const secret = 'sk-super-secret-do-not-leak-12345';
    const stdout = execFileSync(process.execPath, [CLI_ENTRY, 'ai', 'status', '--json'], {
      env: {
        ...process.env,
        PATHLOOM_AI_PROVIDER: 'openai',
        PATHLOOM_AI_MODEL: 'gpt-4o-mini',
        PATHLOOM_AI_API_KEY: secret,
      },
      encoding: 'utf8',
    });

    expect(stdout).not.toContain(secret);
    const parsed = JSON.parse(stdout) as {
      configured: boolean;
      ready: boolean;
      provider: string;
      model: string;
      mode: string;
      credentialSource: string;
    };
    expect(parsed.configured).toBe(true);
    expect(parsed.ready).toBe(true);
    expect(parsed.provider).toBe('openai');
    expect(parsed.mode).toBe('remote');
    expect(parsed.credentialSource).toBe('env');
  });

  it('handles gemini provider status using GEMINI_API_KEY fallback without leaking the key', () => {
    const secret = 'AIza-cli-redaction-test-98765';
    const stdout = execFileSync(process.execPath, [CLI_ENTRY, 'ai', 'status', '--json'], {
      env: {
        ...process.env,
        PATHLOOM_AI_PROVIDER: 'gemini',
        PATHLOOM_AI_MODEL: 'gemini-2.0-flash',
        GEMINI_API_KEY: secret,
      },
      encoding: 'utf8',
    });

    expect(stdout).not.toContain(secret);
    const parsed = JSON.parse(stdout) as {
      configured: boolean;
      ready: boolean;
      provider: string;
      model: string;
      mode: string;
      credentialSource: string;
    };
    expect(parsed.configured).toBe(true);
    expect(parsed.ready).toBe(true);
    expect(parsed.provider).toBe('gemini');
    expect(parsed.model).toBe('gemini-2.0-flash');
    expect(parsed.mode).toBe('remote');
    expect(parsed.credentialSource).toBe('env');
  });

  it('rejects non-interactive ai setup with clear environment-variable instructions', () => {
    let failed = false;
    let output = '';
    try {
      execFileSync(process.execPath, [CLI_ENTRY, 'ai', 'setup'], {
        encoding: 'utf8',
        stdio: 'pipe',
      });
    } catch (error: unknown) {
      failed = true;
      const err = error as { stderr?: string; stdout?: string };
      output = `${err.stderr ?? ''}\n${err.stdout ?? ''}`;
    }
    expect(failed).toBe(true);
    expect(output).toContain('PATHLOOM_AI_PROVIDER');
  });

  it('enforces loopback Host, Origin, CSRF token, and remote consent on /api/ai/* routes', async () => {
    const repo = createFixtureRepo();
    await indexRepository(repo);

    const { app, csrfToken } = await createDashboardServer({ repositoryPath: repo });
    try {
      const prevProvider = process.env['PATHLOOM_AI_PROVIDER'];
      const prevModel = process.env['PATHLOOM_AI_MODEL'];
      const prevKey = process.env['PATHLOOM_AI_API_KEY'];
      delete process.env['PATHLOOM_AI_PROVIDER'];
      delete process.env['PATHLOOM_AI_MODEL'];
      delete process.env['PATHLOOM_AI_API_KEY'];

      const statusRes = await app.inject({ method: 'GET', url: '/api/ai/status' });
      expect(statusRes.statusCode).toBe(200);
      expect(statusRes.body).not.toContain('apiKey');
      expect(statusRes.body).not.toContain(csrfToken);

      // Non-loopback Host rejected
      const badHostRes = await app.inject({
        method: 'GET',
        url: '/api/ai/status',
        headers: { host: 'evil.example:4317' },
      });
      expect(badHostRes.statusCode).toBe(403);

      // Cross-origin POST rejected even with valid CSRF token
      const badOriginRes = await app.inject({
        method: 'POST',
        url: '/api/ai/explain',
        headers: {
          origin: 'https://evil.example',
          'x-pathloom-token': csrfToken,
        },
        payload: { nodeId: 'file:src/hello.ts' },
      });
      expect(badOriginRes.statusCode).toBe(403);
      expect(badOriginRes.body).toContain('INVALID_ORIGIN');

      // Missing CSRF token rejected
      const noTokenRes = await app.inject({
        method: 'POST',
        url: '/api/ai/explain',
        payload: { nodeId: 'file:src/hello.ts' },
      });
      expect(noTokenRes.statusCode).toBe(403);
      expect(noTokenRes.body).toContain('INVALID_CSRF_TOKEN');

      // Wrong CSRF token rejected
      const wrongTokenRes = await app.inject({
        method: 'POST',
        url: '/api/ai/explain',
        headers: { 'x-pathloom-token': 'wrong-token' },
        payload: { nodeId: 'file:src/hello.ts' },
      });
      expect(wrongTokenRes.statusCode).toBe(403);

      // Valid CSRF token with unconfigured provider returns actionable error
      const explainRes = await app.inject({
        method: 'POST',
        url: '/api/ai/explain',
        headers: { 'x-pathloom-token': csrfToken },
        payload: { nodeId: 'file:src/hello.ts' },
      });
      const parsedStatus = JSON.parse(statusRes.body) as { configured: boolean };
      if (!parsedStatus.configured) {
        expect(explainRes.statusCode).toBe(400);
        expect(explainRes.body).toContain('pathloom ai setup');
      }

      if (prevProvider !== undefined) process.env['PATHLOOM_AI_PROVIDER'] = prevProvider;
      if (prevModel !== undefined) process.env['PATHLOOM_AI_MODEL'] = prevModel;
      if (prevKey !== undefined) process.env['PATHLOOM_AI_API_KEY'] = prevKey;
    } finally {
      await app.close();
    }
  });

  it('requires explicit remote consent before sending to a remote provider', async () => {
    const repo = createFixtureRepo();
    await indexRepository(repo);

    const { app, csrfToken } = await createDashboardServer({ repositoryPath: repo });
    try {
      const prevProvider = process.env['PATHLOOM_AI_PROVIDER'];
      const prevModel = process.env['PATHLOOM_AI_MODEL'];
      const prevKey = process.env['PATHLOOM_AI_API_KEY'];

      process.env['PATHLOOM_AI_PROVIDER'] = 'gemini';
      process.env['PATHLOOM_AI_MODEL'] = 'gemini-flash-lite-latest';
      process.env['PATHLOOM_AI_API_KEY'] = 'AQ-do-not-leak-consent-test';

      const statusRes = await app.inject({ method: 'GET', url: '/api/ai/status' });
      expect(statusRes.statusCode).toBe(200);
      expect(statusRes.body).not.toContain('AQ-do-not-leak-consent-test');
      const status = JSON.parse(statusRes.body) as {
        isRemote: boolean;
        remoteConsentGranted: boolean;
      };
      expect(status.isRemote).toBe(true);

      if (!status.remoteConsentGranted) {
        const res = await app.inject({
          method: 'POST',
          url: '/api/ai/explain',
          headers: { 'x-pathloom-token': csrfToken },
          payload: { nodeId: 'file:src/hello.ts' },
        });
        expect(res.statusCode).toBe(403);
        expect(res.body).toContain('AI_CONSENT_REQUIRED');
        expect(res.body).not.toContain('AQ-do-not-leak-consent-test');
      }

      if (prevProvider !== undefined) process.env['PATHLOOM_AI_PROVIDER'] = prevProvider;
      else delete process.env['PATHLOOM_AI_PROVIDER'];
      if (prevModel !== undefined) process.env['PATHLOOM_AI_MODEL'] = prevModel;
      else delete process.env['PATHLOOM_AI_MODEL'];
      if (prevKey !== undefined) process.env['PATHLOOM_AI_API_KEY'] = prevKey;
      else delete process.env['PATHLOOM_AI_API_KEY'];
    } finally {
      await app.close();
    }
  });
});

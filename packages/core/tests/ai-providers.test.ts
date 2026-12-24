import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  GeminiProvider,
  OllamaChatProvider,
  OpenAiCompatibleProvider,
  buildExplanationMessages,
  createSystemCredentialStore,
  detectModelForKey,
  explainSymbolWithAi,
  redactSecretsInSource,
  removeAiConfigFile,
  resolveEffectiveAiConfig,
  revokeAllRemoteConsent,
  saveAiConfigFile,
  setRemoteConsentForProvider,
  truncateSourceSnippet,
  type CredentialStore,
} from '../src/ai/index.js';

const servers: Server[] = [];
const tempDirs: string[] = [];

async function startMockServer(
  handler: Parameters<typeof createServer>[1],
): Promise<{ readonly url: string; readonly close: () => Promise<void> }> {
  const server = createServer(handler);
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${address.port}`,
    close: async () => {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

function makeTempConfigPath(): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'pathloom-ai-test-'));
  tempDirs.push(dir);
  return path.join(dir, 'ai-config.json');
}

afterEach(async () => {
  while (servers.length > 0) {
    const srv = servers.pop();
    if (srv?.listening) {
      await new Promise<void>((resolve) => srv.close(() => resolve()));
    }
  }
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

describe('AI generation providers (strictly separate from embeddings)', () => {
  it('handles Ollama chat responses, /api/tags availability, and missing models', async () => {
    const mock = await startMockServer((req, res) => {
      if (req.url === '/api/tags') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ models: [{ name: 'llama3.2:latest' }] }));
        return;
      }
      if (req.url === '/api/chat') {
        let body = '';
        req.on('data', (chunk: Buffer) => {
          body += chunk.toString('utf8');
        });
        req.on('end', () => {
          const parsed = JSON.parse(body) as { model?: string };
          if (parsed.model === 'missing-model') {
            res.writeHead(404, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'model not found' }));
            return;
          }
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ message: { content: 'Validates tokens locally.' } }));
        });
        return;
      }
      res.writeHead(404).end();
    });

    const installed = new OllamaChatProvider({ baseUrl: mock.url, model: 'llama3.2' });
    const healthOk = await installed.checkAvailability();
    expect(healthOk.available).toBe(true);
    expect(healthOk.modelAvailable).toBe(true);

    const generated = await installed.generate({
      messages: [{ role: 'user', content: 'Explain auth()' }],
    });
    expect(generated.text).toBe('Validates tokens locally.');
    expect(generated.provider).toBe('ollama');

    const missing = new OllamaChatProvider({ baseUrl: mock.url, model: 'missing-model' });
    const healthMissing = await missing.checkAvailability();
    expect(healthMissing.available).toBe(true);
    expect(healthMissing.modelAvailable).toBe(false);
    await expect(
      missing.generate({ messages: [{ role: 'user', content: 'Hi' }] }),
    ).rejects.toMatchObject({ aiCode: 'AI_MODEL_NOT_FOUND' });
  });

  it('handles OpenAI-compatible success, 401 auth failure, 429 rate limit, malformed JSON, and timeout', async () => {
    let mode: 'ok' | '401' | '429' | 'malformed' | 'slow' = 'ok';
    const mock = await startMockServer((req, res) => {
      if (req.url === '/v1/models') {
        if (mode === '401') {
          res.writeHead(401).end();
          return;
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ data: [{ id: 'gpt-4o-mini' }] }));
        return;
      }
      if (req.url === '/v1/chat/completions') {
        if (mode === '401') {
          res.writeHead(401).end();
          return;
        }
        if (mode === '429') {
          res.writeHead(429).end();
          return;
        }
        if (mode === 'malformed') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end('not json at all');
          return;
        }
        if (mode === 'slow') {
          setTimeout(() => {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ choices: [{ message: { content: 'late' } }] }));
          }, 400);
          return;
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ choices: [{ message: { content: 'Explained cleanly.' } }] }));
        return;
      }
      res.writeHead(404).end();
    });

    const provider = new OpenAiCompatibleProvider({
      kind: 'openai-compatible',
      baseUrl: `${mock.url}/v1`,
      model: 'gpt-4o-mini',
      apiKey: 'sk-test-secret',
      timeoutMs: 120,
    });

    const health = await provider.checkAvailability();
    expect(health.available).toBe(true);
    expect(health.modelAvailable).toBe(true);

    const ok = await provider.generate({ messages: [{ role: 'user', content: 'Hi' }] });
    expect(ok.text).toBe('Explained cleanly.');

    mode = '401';
    await expect(
      provider.generate({ messages: [{ role: 'user', content: 'Hi' }] }),
    ).rejects.toMatchObject({ aiCode: 'AI_AUTH_FAILED' });

    mode = '429';
    await expect(
      provider.generate({ messages: [{ role: 'user', content: 'Hi' }] }),
    ).rejects.toMatchObject({ aiCode: 'AI_RATE_LIMITED' });

    mode = 'malformed';
    await expect(
      provider.generate({ messages: [{ role: 'user', content: 'Hi' }] }),
    ).rejects.toMatchObject({ aiCode: 'AI_INVALID_RESPONSE' });

    mode = 'slow';
    await expect(
      provider.generate({ messages: [{ role: 'user', content: 'Hi' }] }),
    ).rejects.toMatchObject({ aiCode: 'AI_TIMEOUT' });
  });

  it('persists non-secret config only and honors env precedence without leaking keys', async () => {
    const configPath = makeTempConfigPath();
    saveAiConfigFile(
      {
        provider: 'openai',
        model: 'gpt-4o-mini',
        baseUrl: 'https://api.openai.com/v1',
        timeoutMs: 30_000,
        maxContextChars: 4_000,
      },
      configPath,
    );

    const rawFile = readFileSync(configPath, 'utf8');
    expect(rawFile).not.toContain('sk-');
    expect(rawFile).not.toContain('apiKey');

    const mockStore: CredentialStore = {
      name: 'mock-keychain',
      isSupported: () => true,
      get: () => Promise.resolve('sk-from-keychain'),
      set: () => Promise.resolve(true),
      remove: () => Promise.resolve(true),
    };

    const resolvedKeychain = await resolveEffectiveAiConfig({
      configPath,
      env: {},
      credentialStore: mockStore,
    });
    expect(resolvedKeychain.effective.credentialSource).toBe('keychain');
    expect(resolvedKeychain.apiKey).toBe('sk-from-keychain');

    const resolvedEnv = await resolveEffectiveAiConfig({
      configPath,
      env: { PATHLOOM_AI_API_KEY: 'sk-from-env', PATHLOOM_AI_MODEL: 'override-model' },
      credentialStore: mockStore,
    });
    expect(resolvedEnv.effective.credentialSource).toBe('env');
    expect(resolvedEnv.effective.model).toBe('override-model');
    expect(resolvedEnv.apiKey).toBe('sk-from-env');

    expect(removeAiConfigFile(configPath)).toBe(true);
    expect(removeAiConfigFile(configPath)).toBe(false);
  });

  it('persists and revokes remote provider consent without affecting non-secret config', async () => {
    const configPath = makeTempConfigPath();
    saveAiConfigFile(
      {
        provider: 'gemini',
        model: 'gemini-flash-lite-latest',
        baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
        timeoutMs: 30_000,
        maxContextChars: 6_000,
      },
      configPath,
    );

    const before = await resolveEffectiveAiConfig({ configPath, env: {} });
    expect(before.effective.remoteConsentGranted).toBe(false);

    expect(setRemoteConsentForProvider('gemini', true, configPath)).toBe(true);
    const afterGrant = await resolveEffectiveAiConfig({ configPath, env: {} });
    expect(afterGrant.effective.remoteConsentGranted).toBe(true);

    expect(revokeAllRemoteConsent(configPath)).toBe(true);
    const afterRevoke = await resolveEffectiveAiConfig({ configPath, env: {} });
    expect(afterRevoke.effective.remoteConsentGranted).toBe(false);
    expect(revokeAllRemoteConsent(configPath)).toBe(false);
  });

  it('redacts common secrets best-effort while preserving line counts and normal code', async () => {
    const fakeStripe = ['sk', 'live', '51Nabcdefghijklmnopqrstuvwxyz'].join('_');
    const sample = [
      'const port = 4317;',
      'const envKey = process.env.OPENAI_API_KEY;',
      'const openai = "sk-proj-abcdefghijklmnopqrstuvwxyz123456";',
      'const geminiLegacy = "AIzaSyExampleKey1234567890abcdefghijklmnop";',
      'const geminiAq = "AQ.AbCdEfGhIjKlMnOpQrStUvWxYz012345";',
      'const aws = "AKIAIOSFODNN7EXAMPLE";',
      'const gh = "ghp_1234567890abcdefghij1234567890";',
      'const slack = "xoxb-123456789012-123456789012-abcdef";',
      `const stripe = "${fakeStripe}";`,
      'const auth = "Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.signaturepart12345";',
      'const password = "super-secret-password-99";',
      '-----BEGIN PRIVATE KEY-----',
      'MIIBVQIBADANBgkqhkiG9w0BAQEFAASCAT8wggE7AgEAAkEA',
      '-----END PRIVATE KEY-----',
      'export function add(a: number, b: number): number { return a + b; }',
    ].join('\n');

    const result = redactSecretsInSource(sample);
    expect(result.redacted).toBe(true);
    expect(result.redactionCount).toBeGreaterThanOrEqual(9);
    expect(result.text.split('\n').length).toBe(sample.split('\n').length);

    expect(result.text).not.toContain('sk-proj-abcdefghijklmnopqrstuvwxyz123456');
    expect(result.text).not.toContain('AIzaSyExampleKey1234567890abcdefghijklmnop');
    expect(result.text).not.toContain('AQ.AbCdEfGhIjKlMnOpQrStUvWxYz012345');
    expect(result.text).not.toContain('AKIAIOSFODNN7EXAMPLE');
    expect(result.text).not.toContain('ghp_1234567890abcdefghij1234567890');
    expect(result.text).not.toContain('xoxb-123456789012-123456789012-abcdef');
    expect(result.text).not.toContain(fakeStripe);
    expect(result.text).not.toContain('super-secret-password-99');
    expect(result.text).not.toContain('MIIBVQIBADANBgkqhkiG9w0BAQEFAASCAT8wggE7AgEAAkEA');

    // Normal code must stay untouched
    expect(result.text).toContain('const port = 4317;');
    expect(result.text).toContain('const envKey = process.env.OPENAI_API_KEY;');
    expect(result.text).toContain(
      'export function add(a: number, b: number): number { return a + b; }',
    );

    const clean = redactSecretsInSource(
      'export function sum(a: number, b: number) { return a + b; }',
    );
    expect(clean.redacted).toBe(false);
    expect(clean.redactionCount).toBe(0);

    let capturedRemotePrompt = '';
    const remoteRes = await explainSymbolWithAi(
      {
        nodeId: 'sym_r',
        name: 'connect',
        kind: 'function',
        filePath: 'src/db.ts',
        startLine: 1,
        endLine: 3,
        isExported: true,
        sourceSnippet: 'const password = "db-real-password-123";',
        sourceTruncated: false,
        callers: [],
        callees: [],
        imports: [],
        importedBy: [],
        parent: [],
        inheritance: [],
        unresolvedCount: 0,
      },
      {
        kind: 'gemini',
        model: 'gemini-flash-lite-latest',
        isRemote: true,
        checkAvailability: () =>
          Promise.resolve({ available: true, modelAvailable: true, message: 'ok' }),
        generate: (req) => {
          capturedRemotePrompt = req.messages.map((m) => m.content).join('\n');
          return Promise.resolve({
            text: 'Connects to DB.',
            provider: 'gemini',
            model: 'gemini-flash-lite-latest',
            durationMs: 10,
          });
        },
      },
    );
    expect(remoteRes.secretsRedacted).toBe(true);
    expect(capturedRemotePrompt).not.toContain('db-real-password-123');
    expect(capturedRemotePrompt).toContain('[REDACTED:SECRET]');
  });

  it('builds bounded explanation context preserving file/line evidence and honest unresolved notes', async () => {
    const snippet = truncateSourceSnippet('x'.repeat(2000), 600);
    expect(snippet.truncated).toBe(true);
    expect(snippet.text).toContain('truncated');

    const { messages, relationshipsIncluded } = buildExplanationMessages({
      nodeId: 'sym_1',
      name: 'verifyToken',
      kind: 'function',
      filePath: 'src/auth.ts',
      startLine: 10,
      endLine: 24,
      isExported: true,
      sourceSnippet: snippet.text,
      sourceTruncated: snippet.truncated,
      callers: [{ name: 'handleLogin', kind: 'function', filePath: 'src/login.ts', startLine: 5 }],
      callees: [],
      imports: [],
      importedBy: [],
      parent: [],
      inheritance: [],
      unresolvedCount: 3,
    });

    expect(relationshipsIncluded).toBe(1);
    const userContent = messages[1]?.content ?? '';
    expect(userContent).toContain('src/auth.ts:10-24');
    expect(userContent).toContain('handleLogin');
    expect(userContent).toContain('3 unresolved/syntactic');

    const result = await explainSymbolWithAi(
      {
        nodeId: 'sym_1',
        name: 'verifyToken',
        kind: 'function',
        filePath: 'src/auth.ts',
        startLine: 10,
        endLine: 24,
        isExported: true,
        sourceSnippet: 'function verifyToken() {}',
        sourceTruncated: false,
        callers: [],
        callees: [],
        imports: [],
        importedBy: [],
        parent: [],
        inheritance: [],
        unresolvedCount: 0,
      },
      {
        kind: 'ollama',
        model: 'llama3.2',
        isRemote: false,
        checkAvailability: () =>
          Promise.resolve({ available: true, modelAvailable: true, message: 'ok' }),
        generate: () =>
          Promise.resolve({
            text: 'Insufficient evidence beyond an empty function stub.',
            provider: 'ollama',
            model: 'llama3.2',
            durationMs: 12,
          }),
      },
    );
    expect(result.explanation).toContain('Insufficient evidence');
    expect(result.isRemote).toBe(false);
  });

  it('detects best available model from /models for any key format without prefix guessing', async () => {
    const geminiMock = await startMockServer((req, res) => {
      expect(req.headers['x-goog-api-key']).toBe('AQ-any-gemini-key-format');
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          models: [
            {
              name: 'models/gemini-2.5-flash-preview-tts',
              supportedGenerationMethods: ['generateContent'],
            },
            {
              name: 'models/text-embedding-004',
              supportedGenerationMethods: ['embedContent'],
            },
            {
              name: 'models/gemini-flash-lite-latest',
              supportedGenerationMethods: ['generateContent'],
            },
            {
              name: 'models/gemini-2.5-pro',
              supportedGenerationMethods: ['generateContent'],
            },
          ],
        }),
      );
    });

    const geminiResult = await detectModelForKey(
      'gemini',
      'AQ-any-gemini-key-format',
      5_000,
      geminiMock.url,
    );
    expect(geminiResult.provider).toBe('gemini');
    expect(geminiResult.model).toBe('gemini-flash-lite-latest');
    expect(geminiResult.availableModels).toEqual(['gemini-flash-lite-latest', 'gemini-2.5-pro']);

    const openAiMock = await startMockServer((req, res) => {
      expect(req.headers.authorization).toBe('Bearer custom-openai-key');
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          data: [
            { id: 'gpt-4o-realtime-preview' },
            { id: 'gpt-4o-mini' },
            { id: 'gpt-4o' },
            { id: 'whisper-1' },
          ],
        }),
      );
    });

    const openAiResult = await detectModelForKey(
      'openai',
      'custom-openai-key',
      5_000,
      openAiMock.url,
    );
    expect(openAiResult.provider).toBe('openai');
    expect(openAiResult.model).toBe('gpt-4o-mini');
    expect(openAiResult.availableModels).toEqual(['gpt-4o-mini', 'gpt-4o']);
  });

  it('handles Gemini REST API via x-goog-api-key header, errors, empty/blocked responses, and timeouts', async () => {
    const secret = 'AIza-mock-gemini-key-secret';
    let mode: 'ok' | '401' | '403' | '404' | '429' | 'malformed' | 'empty' | 'blocked' | 'slow' =
      'ok';
    let sawHeaderKey = '';
    let sawKeyInUrl = false;
    let sawSystemInstruction = false;

    const mock = await startMockServer((req, res) => {
      const reqUrl = req.url ?? '';
      if (reqUrl.includes(secret) || reqUrl.includes('key=')) {
        sawKeyInUrl = true;
      }
      sawHeaderKey = String(req.headers['x-goog-api-key'] ?? '');

      if (reqUrl === '/v1beta/models') {
        if (mode === '401') {
          res.writeHead(401).end();
          return;
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ models: [{ name: 'models/gemini-2.0-flash' }] }));
        return;
      }

      if (reqUrl.endsWith(':generateContent')) {
        let body = '';
        req.on('data', (chunk: Buffer) => {
          body += chunk.toString('utf8');
        });
        req.on('end', () => {
          const parsed = JSON.parse(body) as {
            systemInstruction?: { parts?: ReadonlyArray<{ text?: string }> };
          };
          sawSystemInstruction = Boolean(parsed.systemInstruction?.parts?.length);

          if (mode === '401') {
            res.writeHead(401).end();
            return;
          }
          if (mode === '403') {
            res.writeHead(403).end();
            return;
          }
          if (mode === '404') {
            res.writeHead(404).end();
            return;
          }
          if (mode === '429') {
            res.writeHead(429).end();
            return;
          }
          if (mode === 'malformed') {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end('{broken');
            return;
          }
          if (mode === 'empty') {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ candidates: [{ content: { parts: [] } }] }));
            return;
          }
          if (mode === 'blocked') {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ promptFeedback: { blockReason: 'SAFETY' } }));
            return;
          }
          if (mode === 'slow') {
            setTimeout(() => {
              res.writeHead(200, { 'Content-Type': 'application/json' });
              res.end(
                JSON.stringify({
                  candidates: [{ content: { parts: [{ text: 'late' }] } }],
                }),
              );
            }, 400);
            return;
          }
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              candidates: [{ content: { parts: [{ text: 'Explained by Gemini.' }] } }],
            }),
          );
        });
        return;
      }

      res.writeHead(404).end();
    });

    const provider = new GeminiProvider({
      baseUrl: `${mock.url}/v1beta`,
      model: 'gemini-2.0-flash',
      apiKey: secret,
      timeoutMs: 120,
    });

    const health = await provider.checkAvailability();
    expect(health.available).toBe(true);
    expect(health.modelAvailable).toBe(true);
    expect(sawHeaderKey).toBe(secret);
    expect(sawKeyInUrl).toBe(false);

    const ok = await provider.generate({
      messages: [
        { role: 'system', content: 'Be concise.' },
        { role: 'user', content: 'Explain parse()' },
      ],
    });
    expect(ok.text).toBe('Explained by Gemini.');
    expect(ok.provider).toBe('gemini');
    expect(sawSystemInstruction).toBe(true);
    expect(sawKeyInUrl).toBe(false);

    mode = '401';
    await expect(
      provider.generate({ messages: [{ role: 'user', content: 'Hi' }] }),
    ).rejects.toMatchObject({ aiCode: 'AI_AUTH_FAILED' });

    mode = '403';
    await expect(
      provider.generate({ messages: [{ role: 'user', content: 'Hi' }] }),
    ).rejects.toMatchObject({ aiCode: 'AI_AUTH_FAILED' });

    mode = '404';
    await expect(
      provider.generate({ messages: [{ role: 'user', content: 'Hi' }] }),
    ).rejects.toMatchObject({ aiCode: 'AI_MODEL_NOT_FOUND' });

    mode = '429';
    await expect(
      provider.generate({ messages: [{ role: 'user', content: 'Hi' }] }),
    ).rejects.toMatchObject({ aiCode: 'AI_RATE_LIMITED' });

    mode = 'malformed';
    await expect(
      provider.generate({ messages: [{ role: 'user', content: 'Hi' }] }),
    ).rejects.toMatchObject({ aiCode: 'AI_INVALID_RESPONSE' });

    mode = 'empty';
    await expect(
      provider.generate({ messages: [{ role: 'user', content: 'Hi' }] }),
    ).rejects.toMatchObject({ aiCode: 'AI_INVALID_RESPONSE' });

    mode = 'blocked';
    await expect(
      provider.generate({ messages: [{ role: 'user', content: 'Hi' }] }),
    ).rejects.toMatchObject({ aiCode: 'AI_INVALID_RESPONSE' });

    mode = 'slow';
    await expect(
      provider.generate({ messages: [{ role: 'user', content: 'Hi' }] }),
    ).rejects.toMatchObject({ aiCode: 'AI_TIMEOUT' });

    const missingKey = new GeminiProvider({
      baseUrl: `${mock.url}/v1beta`,
      model: 'gemini-2.0-flash',
      apiKey: null,
    });
    await expect(
      missingKey.generate({ messages: [{ role: 'user', content: 'Hi' }] }),
    ).rejects.toMatchObject({ aiCode: 'AI_AUTH_FAILED' });
  });

  it('disables automatic macOS Keychain persistence and never throws or stores secrets', async () => {
    const macStore = createSystemCredentialStore('darwin');
    expect(macStore.isSupported()).toBe(false);
    expect(macStore.name).toContain('Disabled on macOS');
    expect(macStore.name).toContain('PATHLOOM_AI_API_KEY');

    const secret = 'sk-never-pass-in-argv-macos';
    expect(await macStore.set('provider:openai', secret)).toBe(false);
    expect(await macStore.get('provider:openai')).toBeNull();
    expect(await macStore.remove('provider:openai')).toBe(false);

    const configPath = makeTempConfigPath();
    saveAiConfigFile(
      {
        provider: 'openai',
        model: 'gpt-4o-mini',
        baseUrl: 'https://api.openai.com/v1',
        timeoutMs: 30_000,
        maxContextChars: 6_000,
      },
      configPath,
    );

    const resolvedMissing = await resolveEffectiveAiConfig({
      configPath,
      env: {},
      credentialStore: macStore,
    });
    expect(resolvedMissing.effective.credentialSource).toBe('missing');
    expect(resolvedMissing.apiKey).toBeNull();

    const resolvedEnv = await resolveEffectiveAiConfig({
      configPath,
      env: { PATHLOOM_AI_API_KEY: secret },
      credentialStore: macStore,
    });
    expect(resolvedEnv.effective.credentialSource).toBe('env');
    expect(resolvedEnv.apiKey).toBe(secret);
  });

  it.skipIf(process.platform !== 'win32')(
    'stores, retrieves, rotates, and removes credentials in Windows Credential Manager',
    async () => {
      const store = createSystemCredentialStore();
      expect(store.isSupported()).toBe(true);
      expect(store.name).toBe('Windows Credential Manager');

      const testAccount = `test-pathloom-${Date.now()}`;
      const secretV1 = `sk-test-v1-${Date.now()}`;
      const secretV2 = `sk-test-v2-${Date.now()}`;

      try {
        expect(await store.get(testAccount)).toBeNull();
        expect(await store.set(testAccount, secretV1)).toBe(true);
        expect(await store.get(testAccount)).toBe(secretV1);

        // Rotate / overwrite existing credential
        expect(await store.set(testAccount, secretV2)).toBe(true);
        expect(await store.get(testAccount)).toBe(secretV2);

        // Remove credential
        expect(await store.remove(testAccount)).toBe(true);
        expect(await store.get(testAccount)).toBeNull();
      } finally {
        await store.remove(testAccount);
      }
    },
    30_000,
  );
});

import { createInterface } from 'node:readline';
import {
  AI_ENV_VARS,
  DEFAULT_AI_TIMEOUT_MS,
  DEFAULT_GEMINI_BASE_URL,
  DEFAULT_MAX_CONTEXT_CHARS,
  DEFAULT_OLLAMA_CHAT_BASE_URL,
  DEFAULT_OPENAI_BASE_URL,
  GeminiProvider,
  OllamaChatProvider,
  OpenAiCompatibleProvider,
  createGenerationProvider,
  createSystemCredentialStore,
  credentialAccountForProvider,
  detectModelForKey,
  getUserAiConfigPath,
  isRemoteProvider,
  removeAiConfigFile,
  resolveEffectiveAiConfig,
  revokeAllRemoteConsent,
  sanitizeBaseUrl,
  saveAiConfigFile,
  type AiProviderKind,
} from '@pathloom/core';
import { PathloomError } from '@pathloom/shared';
import type { Command } from 'commander';
import type { CommandRegistrar } from './index.js';

interface StatusOptions {
  readonly check?: boolean;
  readonly json?: boolean;
}

interface RemoveOptions {
  readonly yes?: boolean;
}

export const registerAiCommand: CommandRegistrar = (program: Command): void => {
  const aiCmd = program
    .command('ai')
    .description(
      'Configure, inspect, and remove optional AI chat providers for graph explanations',
    );

  aiCmd
    .command('setup')
    .description(
      'Interactively configure Ollama, OpenAI, Google Gemini, or an OpenAI-compatible chat provider',
    )
    .action(async () => {
      if (!process.stdin.isTTY || !process.stdout.isTTY) {
        throw new PathloomError(
          `Interactive setup requires a TTY terminal. In non-interactive environments, configure environment variables instead:\n` +
            `  ${AI_ENV_VARS.provider}=ollama|openai|gemini|openai-compatible\n` +
            `  ${AI_ENV_VARS.model}=<chat-model-name>\n` +
            `  ${AI_ENV_VARS.baseUrl}=<endpoint-url> (optional for ollama/openai/gemini)\n` +
            `  ${AI_ENV_VARS.apiKey}=<secret> (or ${AI_ENV_VARS.geminiApiKey} for Gemini; never pass as a CLI flag)`,
          'AI_NON_INTERACTIVE',
        );
      }

      await runInteractiveSetup();
    });

  aiCmd
    .command('status')
    .description('Show configured AI explanation provider and readiness without exposing secrets')
    .option(
      '--check',
      'Safely verify server/model reachability (never runs paid generation)',
      false,
    )
    .option('--json', 'Output AI status as machine-readable JSON', false)
    .action(async (options: StatusOptions) => {
      const { effective, apiKey } = await resolveEffectiveAiConfig();
      const health =
        options.check && effective.configured
          ? await createGenerationProvider(effective, apiKey).checkAvailability()
          : null;

      const ready =
        effective.configured &&
        (effective.provider === 'ollama' || effective.credentialSource !== 'missing') &&
        (health === null || (health.available && health.modelAvailable !== false));

      const payload = {
        configured: effective.configured,
        ready,
        provider: effective.provider,
        model: effective.model,
        mode: effective.configured ? (effective.isRemote ? 'remote' : 'local') : null,
        baseUrl: effective.baseUrl,
        configPath: effective.configPath,
        credentialSource: effective.credentialSource,
        remoteConsentGranted: effective.remoteConsentGranted,
        healthCheck: health,
      };

      if (options.json) {
        process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
        return;
      }

      const lines = [
        `AI explanation status:`,
        `  Configured: ${payload.configured ? 'Yes' : 'No'}`,
        `  Provider: ${payload.provider ?? 'none'}`,
        `  Model: ${payload.model ?? 'none'}`,
        `  Mode: ${payload.mode ?? 'none'}`,
        `  Base URL: ${payload.baseUrl ?? 'none'}`,
        `  Credential source: ${payload.credentialSource}`,
        `  Config file: ${payload.configPath}`,
        `  Ready for explanations: ${payload.ready ? 'Yes' : 'No'}`,
        ...(effective.isRemote
          ? [`  Remote consent saved: ${effective.remoteConsentGranted ? 'Yes' : 'No'}`]
          : []),
      ];

      if (health) {
        lines.push(`  Availability check: ${health.message}`);
      } else if (effective.configured) {
        if (
          effective.provider !== 'ollama' &&
          effective.credentialSource === 'missing' &&
          process.platform === 'darwin'
        ) {
          lines.push(
            `  Note: Automatic macOS Keychain storage is disabled to avoid exposing secrets in process arguments. Set ${AI_ENV_VARS.apiKey}${effective.provider === 'gemini' ? ` (or ${AI_ENV_VARS.geminiApiKey})` : ''} in your shell environment.`,
          );
        }
        lines.push(
          `  Tip: Run "pathloom ai status --check" to verify connectivity without generation.`,
        );
      } else {
        lines.push(`  Tip: Run "pathloom ai setup" to configure an optional chat provider.`);
      }

      process.stdout.write(`${lines.join('\n')}\n`);
    });

  aiCmd
    .command('remove')
    .description('Remove user-level AI configuration and stored API credentials')
    .option('--yes', 'Skip confirmation prompt', false)
    .action(async (options: RemoveOptions) => {
      const configPath = getUserAiConfigPath();
      const { effective } = await resolveEffectiveAiConfig();

      if (!options.yes) {
        if (!process.stdin.isTTY || !process.stdout.isTTY) {
          throw new PathloomError(
            'Refusing to remove AI configuration non-interactively without --yes.',
            'AI_NON_INTERACTIVE',
          );
        }
        const confirmed = await askYesNo(
          `Remove AI configuration at ${configPath} and any stored credential? (y/N): `,
        );
        if (!confirmed) {
          process.stdout.write('Cancelled. No AI configuration was removed.\n');
          return;
        }
      }

      const store = createSystemCredentialStore();
      let credentialRemoved = false;
      if (effective.provider && effective.provider !== 'ollama' && store.isSupported()) {
        credentialRemoved = await store.remove(credentialAccountForProvider(effective.provider));
      }

      const configRemoved = removeAiConfigFile(configPath);
      if (configRemoved || credentialRemoved) {
        process.stdout.write(
          `Removed AI configuration (${configRemoved ? 'config deleted' : 'no config file'})` +
            `${credentialRemoved ? ' and stored OS credential' : ''}.\n` +
            (effective.provider && effective.provider !== 'ollama' && !store.isSupported()
              ? `Note: ${store.name}. If you set an environment variable, unset it in your shell profile manually.\n`
              : '') +
            `Repository .pathloom/ indexes and embeddings were not touched.\n`,
        );
      } else {
        process.stdout.write('No saved AI configuration found.\n');
      }
    });

  aiCmd
    .command('revoke-consent')
    .description('Revoke saved consent for sending code context to remote AI providers')
    .action(() => {
      const revoked = revokeAllRemoteConsent();
      process.stdout.write(
        revoked
          ? 'Revoked saved remote AI consent. Future remote explanations will ask for confirmation again.\n'
          : 'No saved remote AI consent found.\n',
      );
    });
};

async function runInteractiveSetup(): Promise<void> {
  process.stdout.write(
    [
      'Pathloom AI Explanation Setup',
      'Note: Explanations require a chat/generation model (not an embedding model like nomic-embed-text).',
      '',
      'Choose a provider:',
      '  1) Ollama (local chat model)',
      '  2) OpenAI (remote API)',
      '  3) Google Gemini (remote API)',
      '  4) OpenAI-compatible endpoint (custom base URL)',
      '',
    ].join('\n'),
  );

  const choice = (await promptLine('Enter choice [1-4]: ')).trim();
  let provider: AiProviderKind;
  if (choice === '1') provider = 'ollama';
  else if (choice === '2') provider = 'openai';
  else if (choice === '3') provider = 'gemini';
  else if (choice === '4') provider = 'openai-compatible';
  else {
    throw new PathloomError('Setup cancelled: invalid provider selection.', 'AI_CANCELLED');
  }

  let baseUrl = '';
  if (provider === 'ollama') {
    const input = (await promptLine(`Ollama base URL [${DEFAULT_OLLAMA_CHAT_BASE_URL}]: `)).trim();
    baseUrl = sanitizeBaseUrl(input || DEFAULT_OLLAMA_CHAT_BASE_URL);
  } else if (provider === 'openai') {
    baseUrl = DEFAULT_OPENAI_BASE_URL;
  } else if (provider === 'gemini') {
    baseUrl = DEFAULT_GEMINI_BASE_URL;
    process.stdout.write(
      'Note: Gemini API free-tier access and quota limits depend on Google availability and your account/project eligibility. Usage is not guaranteed to be free.\n',
    );
  } else {
    const input = (
      await promptLine('OpenAI-compatible base URL (e.g. http://127.0.0.1:8080/v1): ')
    ).trim();
    if (!input) {
      throw new PathloomError(
        'Base URL is required for OpenAI-compatible endpoints.',
        'AI_INVALID_CONFIG',
      );
    }
    baseUrl = sanitizeBaseUrl(input);
  }

  let apiKey: string | null = null;
  const store = createSystemCredentialStore();
  let keyStoredInKeychain = false;
  let detectedModel: string | null = null;
  let skipValidation = false;

  if (provider !== 'ollama') {
    const envKey =
      process.env[AI_ENV_VARS.apiKey]?.trim() ||
      (provider === 'gemini' ? process.env[AI_ENV_VARS.geminiApiKey]?.trim() : undefined);
    if (envKey) {
      apiKey = envKey;
      const sourceName = process.env[AI_ENV_VARS.apiKey]?.trim()
        ? AI_ENV_VARS.apiKey
        : AI_ENV_VARS.geminiApiKey;
      process.stdout.write(`Using API key from ${sourceName} environment variable.\n`);
    } else {
      const entered = await promptHidden(
        provider === 'gemini'
          ? 'Gemini API key from Google AI Studio (input hidden): '
          : 'API key (input hidden): ',
      );
      if (!entered) {
        throw new PathloomError('API key is required for this provider.', 'AI_INVALID_CONFIG');
      }
      apiKey = entered;
    }

    if ((provider === 'gemini' || provider === 'openai') && apiKey) {
      process.stdout.write(
        'Checking available models for your key (no generation call, no source sent)...\n',
      );
      try {
        const picked = await detectModelForKey(provider, apiKey, 10_000, baseUrl);
        detectedModel = picked.model;
        process.stdout.write(`Detected best available model: ${picked.model}\n`);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to list models.';
        process.stdout.write(
          `Could not auto-detect model (${msg}). You can enter a model manually below.\n`,
        );
      }
    }
  }

  const defaultModel =
    detectedModel ??
    (provider === 'ollama'
      ? 'llama3.2'
      : provider === 'openai'
        ? 'gpt-4o-mini'
        : provider === 'gemini'
          ? 'gemini-flash-lite-latest'
          : '');
  const modelInput = (
    await promptLine(
      defaultModel ? `Chat/generation model [${defaultModel}]: ` : 'Chat/generation model: ',
    )
  ).trim();
  const model = modelInput || defaultModel;
  if (!model) {
    throw new PathloomError('A chat/generation model name is required.', 'AI_INVALID_CONFIG');
  }

  if (detectedModel !== null && model === detectedModel) {
    skipValidation = true;
  }

  if (provider !== 'ollama') {
    const remote = isRemoteProvider(provider, baseUrl);
    if (remote) {
      const destination = provider === 'gemini' ? 'Google (Gemini API)' : 'this remote provider';
      process.stdout.write(
        `\nPrivacy notice: When you click "Explain with AI", Pathloom sends the selected symbol's bounded source snippet (best-effort secret redaction applies, but cannot guarantee removal of all secrets) and direct 1-hop graph summaries (never the whole repository) to ${destination}.\n`,
      );
      const ok = await askYesNo(
        skipValidation
          ? 'Save this configuration? (y/N): '
          : 'Continue and validate connectivity/model (no generation call)? (y/N): ',
      );
      if (!ok) {
        process.stdout.write('Setup cancelled. Nothing was saved.\n');
        return;
      }
    }
  }

  if (!skipValidation) {
    process.stdout.write(
      'Validating provider connectivity and model availability (no generation call)...\n',
    );
    const tempProvider =
      provider === 'ollama'
        ? new OllamaChatProvider({ baseUrl, model, timeoutMs: 10_000 })
        : provider === 'gemini'
          ? new GeminiProvider({ baseUrl, model, apiKey, timeoutMs: 10_000 })
          : new OpenAiCompatibleProvider({
              kind: provider,
              baseUrl,
              model,
              apiKey,
              timeoutMs: 10_000,
            });

    const check = await tempProvider.checkAvailability();
    process.stdout.write(`${check.message}\n`);
    if (!check.available || check.modelAvailable === false) {
      const saveAnyway = await askYesNo(
        'Validation did not fully pass. Save non-secret config anyway? (y/N): ',
      );
      if (!saveAnyway) {
        process.stdout.write('Setup cancelled. Nothing was saved.\n');
        return;
      }
    }
  }

  if (
    provider !== 'ollama' &&
    apiKey &&
    !process.env[AI_ENV_VARS.apiKey]?.trim() &&
    !(provider === 'gemini' && process.env[AI_ENV_VARS.geminiApiKey]?.trim())
  ) {
    if (store.isSupported()) {
      keyStoredInKeychain = await store.set(credentialAccountForProvider(provider), apiKey);
    }
    if (!keyStoredInKeychain) {
      process.stdout.write(
        `\nAutomatic OS credential storage is not enabled on this platform (${store.name}).\n` +
          `Pathloom will NOT write your API key to plaintext files.\n` +
          `Set ${AI_ENV_VARS.apiKey}${provider === 'gemini' ? ` (or ${AI_ENV_VARS.geminiApiKey})` : ''} in your shell environment before running the dashboard.\n`,
      );
    }
  }

  const configPath = getUserAiConfigPath();
  saveAiConfigFile(
    {
      provider,
      model,
      baseUrl,
      timeoutMs: DEFAULT_AI_TIMEOUT_MS,
      maxContextChars: DEFAULT_MAX_CONTEXT_CHARS,
    },
    configPath,
  );

  process.stdout.write(
    `\nSaved non-secret AI configuration to ${configPath}.\n` +
      (keyStoredInKeychain ? `Stored API key securely in ${store.name}.\n` : '') +
      `Run "pathloom ai status --check" anytime to verify readiness.\n`,
  );
}

function promptLine(question: string): Promise<string> {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer);
    });
  });
}

async function askYesNo(question: string): Promise<boolean> {
  const answer = (await promptLine(question)).trim().toLowerCase();
  return answer === 'y' || answer === 'yes';
}

function promptHidden(question: string): Promise<string> {
  return new Promise((resolve) => {
    process.stdout.write(question);
    let value = '';
    const stdin = process.stdin;
    const wasRaw = stdin.isRaw;
    stdin.setRawMode(true);
    stdin.resume();

    const onData = (chunk: Buffer): void => {
      const str = chunk.toString('utf8');
      for (const ch of str) {
        if (ch === '\r' || ch === '\n') {
          stdin.setRawMode(Boolean(wasRaw));
          stdin.pause();
          stdin.removeListener('data', onData);
          process.stdout.write('\n');
          resolve(value.trim());
          return;
        }
        if (ch === '\u0003') {
          stdin.setRawMode(Boolean(wasRaw));
          stdin.pause();
          stdin.removeListener('data', onData);
          process.stdout.write('\n');
          resolve('');
          return;
        }
        if (ch === '\u007f' || ch === '\b') {
          value = value.slice(0, -1);
        } else {
          value += ch;
        }
      }
    };

    stdin.on('data', onData);
  });
}

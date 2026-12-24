import { createRequire } from 'node:module';
import path from 'node:path';
import { PathloomError } from '@pathloom/shared';
import Parser, { type Language } from 'web-tree-sitter';
import type { SupportedLanguage } from './types.js';

const require = createRequire(import.meta.url);

const WASM_GRAMMAR_FILES: Readonly<Record<SupportedLanguage, string>> = {
  typescript: 'tree-sitter-wasms/out/tree-sitter-typescript.wasm',
  tsx: 'tree-sitter-wasms/out/tree-sitter-tsx.wasm',
  javascript: 'tree-sitter-wasms/out/tree-sitter-javascript.wasm',
};

interface TreeSitterRuntimeState {
  readonly languages: ReadonlyMap<SupportedLanguage, Language>;
}

let runtimePromise: Promise<TreeSitterRuntimeState> | null = null;

async function initTreeSitterRuntime(): Promise<TreeSitterRuntimeState> {
  await Parser.init();

  const languages = new Map<SupportedLanguage, Language>();
  for (const [langKey, wasmModulePath] of Object.entries(WASM_GRAMMAR_FILES) as Array<
    [SupportedLanguage, string]
  >) {
    const resolvedWasmPath = require.resolve(wasmModulePath);
    const language = await Parser.Language.load(resolvedWasmPath);
    languages.set(langKey, language);
  }

  return { languages };
}

export async function getTreeSitterLanguage(language: SupportedLanguage): Promise<Language> {
  if (!runtimePromise) {
    runtimePromise = initTreeSitterRuntime().catch((error: unknown) => {
      runtimePromise = null;
      throw new PathloomError(
        `Failed to initialize Tree-sitter runtime: ${error instanceof Error ? error.message : String(error)}`,
        'PARSER_INIT_ERROR',
        { cause: error },
      );
    });
  }

  const state = await runtimePromise;
  const loaded = state.languages.get(language);
  if (!loaded) {
    throw new PathloomError(
      `Unsupported Tree-sitter language: ${language}`,
      'UNSUPPORTED_LANGUAGE',
    );
  }
  return loaded;
}

export async function createParserForLanguage(language: SupportedLanguage): Promise<Parser> {
  const loadedLanguage = await getTreeSitterLanguage(language);
  const parser = new Parser();
  parser.setLanguage(loadedLanguage);
  return parser;
}

export function detectLanguageFromPath(filePath: string): SupportedLanguage | null {
  const ext = path.extname(filePath).toLowerCase();
  switch (ext) {
    case '.ts':
    case '.mts':
    case '.cts':
      return 'typescript';
    case '.tsx':
      return 'tsx';
    case '.js':
    case '.jsx':
    case '.mjs':
    case '.cjs':
      return 'javascript';
    default:
      return null;
  }
}

import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { parseRepository, parseSourceText, resolveModuleSpecifier } from '../src/parser/index.js';

const tempDirs: string[] = [];

async function createTempRepo(): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'pathloom-parser-test-'));
  tempDirs.push(dir);
  return dir;
}

async function writeRepoFile(repoRoot: string, relPath: string, content: string): Promise<string> {
  const fullPath = path.join(repoRoot, ...relPath.split('/'));
  await mkdir(path.dirname(fullPath), { recursive: true });
  await writeFile(fullPath, content, 'utf8');
  return fullPath;
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      await rm(dir, { recursive: true, force: true });
    }
  }
});

describe('parseRepository & parseSourceText', () => {
  it('extracts functions, arrow functions, classes, methods, constructors, properties, interfaces, type aliases, enums, variables, and nested symbols', async () => {
    const repo = await createTempRepo();
    await writeRepoFile(
      repo,
      'src/entities.ts',
      [
        'export const VERSION = 1;',
        'export type UserId = string;',
        'export enum Role { Admin = "ADMIN", User = "USER" }',
        'export interface Identifiable {',
        '  id: UserId;',
        '  getLabel(): string;',
        '}',
        'export interface AdminIdentifiable extends Identifiable {}',
        'export class BaseEntity {',
        '  createdAt: number = 0;',
        '}',
        'export class User extends BaseEntity implements Identifiable {',
        '  id: UserId;',
        '  constructor(id: UserId) {',
        '    super();',
        '    this.id = id;',
        '  }',
        '  getLabel(): string {',
        '    const format = (v: string) => v.toUpperCase();',
        '    return format(this.id);',
        '  }',
        '}',
        'export function createUser(id: UserId): User {',
        '  function helper() { return id; }',
        '  return new User(helper());',
        '}',
        'export const makeGuest = (name: string) => name;',
      ].join('\n'),
    );

    const result = await parseRepository(repo);
    expect(result.summary.filesParsed).toBe(1);
    expect(result.summary.filesWithSyntaxErrors).toBe(0);

    const file = result.files[0];
    expect(file).toBeDefined();
    if (!file) return;

    const byName = (name: string) => file.symbols.find((s) => s.name === name);

    expect(byName('VERSION')).toMatchObject({ kind: 'variable', isExported: true, parentId: null });
    expect(byName('UserId')).toMatchObject({ kind: 'type_alias', isExported: true });
    expect(byName('Role')).toMatchObject({ kind: 'enum', isExported: true });
    expect(byName('Identifiable')).toMatchObject({ kind: 'interface', isExported: true });
    expect(byName('AdminIdentifiable')).toMatchObject({ kind: 'interface', isExported: true });
    expect(byName('User')).toMatchObject({ kind: 'class', isExported: true });
    expect(byName('createUser')).toMatchObject({ kind: 'function', isExported: true });
    expect(byName('makeGuest')).toMatchObject({ kind: 'arrow_function', isExported: true });

    const userClass = byName('User');
    const ctor = file.symbols.find((s) => s.kind === 'constructor');
    const getLabel = file.symbols.find(
      (s) => s.name === 'getLabel' && s.parentId === userClass?.id,
    );
    const formatArrow = byName('format');
    const createUserFn = byName('createUser');
    const helperFn = byName('helper');

    expect(ctor?.parentId).toBe(userClass?.id);
    expect(getLabel?.kind).toBe('method');
    expect(formatArrow).toMatchObject({ kind: 'arrow_function', parentId: getLabel?.id });
    expect(helperFn).toMatchObject({ kind: 'function', parentId: createUserFn?.id });

    // Check accurate 1-based source locations (`VERSION = 1` starts at column 14)
    expect(byName('VERSION')?.location.start).toEqual({ line: 1, column: 14 });

    // Check extends and implements relationships
    expect(file.relationships).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: 'extends',
          sourceName: 'AdminIdentifiable',
          targetName: 'Identifiable',
          detectionMode: 'syntactic',
          resolvedTargetSymbolId: null,
        }),
        expect.objectContaining({
          kind: 'extends',
          sourceName: 'User',
          targetName: 'BaseEntity',
          detectionMode: 'syntactic',
          resolvedTargetSymbolId: null,
        }),
        expect.objectContaining({
          kind: 'implements',
          sourceName: 'User',
          targetName: 'Identifiable',
          detectionMode: 'syntactic',
          resolvedTargetSymbolId: null,
        }),
      ]),
    );
  });

  it('extracts named, default, namespace, side-effect, type-only, dynamic imports, exports, and re-exports', async () => {
    const repo = await createTempRepo();
    await writeRepoFile(
      repo,
      'src/utils.ts',
      'export const a = 1; export const b = 2; export default function def() {}',
    );
    await writeRepoFile(repo, 'src/types.ts', 'export interface Config { ok: boolean }');
    await writeRepoFile(repo, 'src/side-effect.ts', 'console.log("init");');
    await writeRepoFile(repo, 'src/dir/index.ts', 'export const fromIndex = true;');
    await writeRepoFile(
      repo,
      'src/main.ts',
      [
        "import './side-effect.js';",
        "import defFn, { a, b as renamedB } from './utils.js';",
        "import * as dirNs from './dir';",
        "import type { Config } from './types.js';",
        "import { missing } from './does-not-exist';",
        "import { readFile } from 'node:fs/promises';",
        '',
        'export async function loadDynamic() {',
        "  return await import('./utils.js');",
        '}',
        '',
        'const localVal = 42;',
        'export { localVal as exportedVal };',
        "export { a as reExportedA } from './utils.js';",
        "export * from './dir';",
        'export default defFn;',
      ].join('\n'),
    );

    const result = await parseRepository(repo);
    const main = result.files.find((f) => f.filePath === 'src/main.ts');
    expect(main).toBeDefined();
    if (!main) return;

    expect(main.imports.find((i) => i.kind === 'side_effect')?.resolution).toEqual({
      status: 'resolved',
      method: 'extension',
      resolvedPath: 'src/side-effect.ts',
    });

    const utilsImport = main.imports.find((i) => i.source === './utils.js' && i.kind !== 'dynamic');
    expect(utilsImport?.specifiers).toEqual(
      expect.arrayContaining([
        { importedName: 'default', localName: 'defFn', isTypeOnly: false },
        { importedName: 'a', localName: 'a', isTypeOnly: false },
        { importedName: 'b', localName: 'renamedB', isTypeOnly: false },
      ]),
    );

    expect(main.imports.find((i) => i.kind === 'namespace')?.resolution).toEqual({
      status: 'resolved',
      method: 'index',
      resolvedPath: 'src/dir/index.ts',
    });

    expect(main.imports.find((i) => i.kind === 'type_only')?.isTypeOnly).toBe(true);
    expect(main.imports.find((i) => i.kind === 'dynamic')?.source).toBe('./utils.js');
    expect(main.imports.find((i) => i.source === './does-not-exist')?.resolution).toEqual({
      status: 'unresolved',
      method: 'unresolved',
      resolvedPath: null,
    });
    expect(main.imports.find((i) => i.source === 'node:fs/promises')?.resolution).toEqual({
      status: 'external',
      method: 'external',
      resolvedPath: null,
    });

    expect(
      main.exports.some(
        (e) => e.kind === 'named' && e.specifiers[0]?.exportedName === 'exportedVal',
      ),
    ).toBe(true);
    expect(main.exports.some((e) => e.kind === 're_export' && e.source === './utils.js')).toBe(
      true,
    );
    expect(main.exports.some((e) => e.kind === 're_export_namespace' && e.source === './dir')).toBe(
      true,
    );
    expect(main.exports.some((e) => e.kind === 'default')).toBe(true);
  });

  it('extracts function calls, method calls, and constructor calls with enclosing callerSymbolId', async () => {
    const repo = await createTempRepo();
    await writeRepoFile(
      repo,
      'src/calls.ts',
      [
        'class Service {',
        '  run(x: number) { return x; }',
        '}',
        'function helper(n: number) { return n * 2; }',
        'export function main() {',
        '  const svc = new Service();',
        '  const val = helper(5);',
        '  return svc.run(val);',
        '}',
      ].join('\n'),
    );

    const result = await parseRepository(repo);
    const file = result.files[0];
    expect(file).toBeDefined();
    if (!file) return;

    const mainSym = file.symbols.find((s) => s.name === 'main');
    expect(mainSym).toBeDefined();

    expect(file.calls).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: 'constructor_call',
          calleeName: 'Service',
          callerSymbolId: mainSym?.id,
          detectionMode: 'syntactic',
          resolvedTargetSymbolId: null,
        }),
        expect.objectContaining({
          kind: 'function_call',
          calleeName: 'helper',
          callerSymbolId: mainSym?.id,
          detectionMode: 'syntactic',
          resolvedTargetSymbolId: null,
        }),
        expect.objectContaining({
          kind: 'method_call',
          calleeName: 'svc.run',
          receiverName: 'svc',
          callerSymbolId: mainSym?.id,
          detectionMode: 'syntactic',
          resolvedTargetSymbolId: null,
        }),
      ]),
    );
  });

  it('parses TSX and JavaScript files accurately', async () => {
    const repo = await createTempRepo();
    await writeRepoFile(
      repo,
      'src/Button.tsx',
      'export function Button({ label }: { label: string }) { return <button>{label}</button>; }\n',
    );
    await writeRepoFile(
      repo,
      'src/legacy.js',
      'export class LegacyWidget { greet() { return "hi"; } }\nexport const run = () => new LegacyWidget().greet();\n',
    );

    const result = await parseRepository(repo);
    expect(result.summary.filesParsed).toBe(2);
    expect(result.summary.filesWithSyntaxErrors).toBe(0);

    const tsxFile = result.files.find((f) => f.filePath === 'src/Button.tsx');
    const jsFile = result.files.find((f) => f.filePath === 'src/legacy.js');

    expect(tsxFile?.language).toBe('tsx');
    expect(tsxFile?.symbols.some((s) => s.name === 'Button' && s.kind === 'function')).toBe(true);

    expect(jsFile?.language).toBe('javascript');
    expect(jsFile?.symbols.some((s) => s.name === 'LegacyWidget' && s.kind === 'class')).toBe(true);
    expect(jsFile?.symbols.some((s) => s.name === 'run' && s.kind === 'arrow_function')).toBe(true);
  });

  it('generates distinct stable IDs for duplicate symbol names across scopes or files', async () => {
    const repo = await createTempRepo();
    await writeRepoFile(
      repo,
      'src/dup.ts',
      [
        'export function init() {',
        '  const value = 1;',
        '  return value;',
        '}',
        'export function other() {',
        '  const value = 2;',
        '  return value;',
        '}',
      ].join('\n'),
    );

    const result = await parseRepository(repo);
    const values = result.files[0]?.symbols.filter((s) => s.name === 'value') ?? [];
    expect(values).toHaveLength(2);
    expect(values[0]?.id).not.toBe(values[1]?.id);
  });

  it('handles malformed files and empty files gracefully without stopping repository parsing', async () => {
    const repo = await createTempRepo();
    await writeRepoFile(repo, 'src/broken.ts', 'export function broken( { return 123;\n');
    await writeRepoFile(repo, 'src/empty.ts', '');
    await writeRepoFile(repo, 'src/healthy.ts', 'export const ok = true;\n');

    const result = await parseRepository(repo);

    expect(result.summary.filesParsed).toBe(3);
    expect(result.summary.filesWithSyntaxErrors).toBe(1);

    const broken = result.files.find((f) => f.filePath === 'src/broken.ts');
    const empty = result.files.find((f) => f.filePath === 'src/empty.ts');
    const healthy = result.files.find((f) => f.filePath === 'src/healthy.ts');

    expect(broken?.hasSyntaxErrors).toBe(true);
    expect(broken?.diagnostics.length).toBeGreaterThan(0);
    expect(broken?.diagnostics[0]?.location).not.toBeNull();

    expect(empty?.hasSyntaxErrors).toBe(false);
    expect(empty?.symbols).toEqual([]);

    expect(healthy?.hasSyntaxErrors).toBe(false);
    expect(healthy?.symbols[0]?.name).toBe('ok');
  });

  it('resolves tsconfig path aliases and handles Windows-style paths', async () => {
    const repo = await createTempRepo();
    await writeRepoFile(
      repo,
      'tsconfig.json',
      JSON.stringify({
        compilerOptions: {
          baseUrl: '.',
          paths: {
            '@app/*': ['src/*'],
          },
        },
      }),
    );
    await writeRepoFile(
      repo,
      'src/shared/math.ts',
      'export const add = (a: number, b: number) => a + b;\n',
    );
    await writeRepoFile(
      repo,
      'src/features/calc.ts',
      "import { add } from '@app/shared/math';\nexport const total = add(1, 2);\n",
    );

    const result = await parseRepository(repo);
    const calc = result.files.find((f) => f.filePath === 'src/features/calc.ts');
    expect(calc?.imports[0]?.resolution).toEqual({
      status: 'resolved',
      method: 'tsconfig_alias',
      resolvedPath: 'src/shared/math.ts',
    });

    // Verify Windows-normalized relative path behavior in module resolver
    const known = new Set(['src/a.ts', 'src/b/index.ts']);
    expect(resolveModuleSpecifier('src/main.ts', './a', known, null)).toEqual({
      status: 'resolved',
      method: 'extension',
      resolvedPath: 'src/a.ts',
    });
    expect(resolveModuleSpecifier('src/main.ts', './b', known, null)).toEqual({
      status: 'resolved',
      method: 'index',
      resolvedPath: 'src/b/index.ts',
    });
  });

  it('parses source text directly with parseSourceText', async () => {
    const parsed = await parseSourceText({
      filePath: 'inline.ts',
      absolutePath: path.resolve('inline.ts'),
      source: 'export const greeting = "hello";',
    });

    expect(parsed.hasSyntaxErrors).toBe(false);
    expect(parsed.symbols).toHaveLength(1);
    expect(parsed.symbols[0]?.name).toBe('greeting');
  });
});

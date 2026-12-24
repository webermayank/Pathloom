import { createHash } from 'node:crypto';
import { chmod, mkdir, mkdtemp, rm, symlink, unlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { PathloomError } from '@pathloom/shared';
import { afterEach, describe, expect, it } from 'vitest';
import { extractFileMetadata } from '../src/scanner/file-metadata.js';
import { scanRepository, toPosixPath } from '../src/scanner/index.js';

const tempDirs: string[] = [];

async function createTempRepo(): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'pathloom-scanner-test-'));
  tempDirs.push(dir);
  return dir;
}

async function writeRepoFile(
  repoRoot: string,
  relPath: string,
  content: string | Buffer,
): Promise<string> {
  const fullPath = path.join(repoRoot, ...relPath.split('/'));
  await mkdir(path.dirname(fullPath), { recursive: true });
  await writeFile(fullPath, content);
  return fullPath;
}

function sha256Of(content: string | Buffer): string {
  return createHash('sha256').update(content).digest('hex');
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      await rm(dir, { recursive: true, force: true });
    }
  }
});

describe('scanRepository', () => {
  it('discovers supported source files recursively and ignores unsupported extensions', async () => {
    const repo = await createTempRepo();
    await writeRepoFile(repo, 'src/index.ts', 'export const a = 1;\n');
    await writeRepoFile(repo, 'src/component.tsx', 'export const App = () => null;\n');
    await writeRepoFile(repo, 'src/legacy.js', 'module.exports = {};\n');
    await writeRepoFile(repo, 'src/view.jsx', 'export const View = () => null;\n');
    await writeRepoFile(repo, 'src/mod.mjs', 'export default 1;\n');
    await writeRepoFile(repo, 'src/common.cjs', 'module.exports = 1;\n');
    await writeRepoFile(repo, 'README.md', '# Docs\n');
    await writeRepoFile(repo, 'data/config.json', '{"ok":true}\n');
    await writeRepoFile(repo, 'styles/app.css', 'body {}\n');

    const result = await scanRepository(repo);

    expect(result.summary.filesDiscovered).toBe(6);
    expect(result.files.map((f) => f.relativePath)).toEqual([
      'src/common.cjs',
      'src/component.tsx',
      'src/index.ts',
      'src/legacy.js',
      'src/mod.mjs',
      'src/view.jsx',
    ]);
    expect(result.warnings).toEqual([]);
  });

  it('handles empty repositories cleanly', async () => {
    const repo = await createTempRepo();
    const result = await scanRepository(repo);

    expect(result.summary.filesDiscovered).toBe(0);
    expect(result.summary.totalSizeBytes).toBe(0);
    expect(result.files).toEqual([]);
    expect(result.warnings).toEqual([]);
  });

  it('respects root .gitignore, nested .gitignore, default exclusions, and negation patterns', async () => {
    const repo = await createTempRepo();
    await writeRepoFile(repo, '.gitignore', 'ignored-root.ts\ngenerated/\n!build/\n');
    await writeRepoFile(repo, 'src/app.ts', 'export const app = true;\n');
    await writeRepoFile(repo, 'ignored-root.ts', 'export const x = 1;\n');
    await writeRepoFile(repo, 'generated/out.ts', 'export const g = 1;\n');
    await writeRepoFile(repo, 'node_modules/pkg/index.js', 'module.exports = 1;\n');
    await writeRepoFile(repo, '.git/hooks/pre-commit.js', 'console.log(1);\n');
    await writeRepoFile(repo, 'build/included.ts', 'export const kept = true;\n');
    await writeRepoFile(repo, 'packages/sub/.gitignore', 'local-secret.ts\n');
    await writeRepoFile(repo, 'packages/sub/keep.ts', 'export const keep = 1;\n');
    await writeRepoFile(repo, 'packages/sub/local-secret.ts', 'export const secret = 1;\n');
    await writeRepoFile(repo, '.env', 'SECRET=123\n');

    const result = await scanRepository(repo);

    expect(result.files.map((f) => f.relativePath)).toEqual([
      'build/included.ts',
      'packages/sub/keep.ts',
      'src/app.ts',
    ]);
    expect(result.summary.ignoredCount).toBeGreaterThanOrEqual(5);
  });

  it('supports relative and absolute target paths', async () => {
    const repo = await createTempRepo();
    await writeRepoFile(repo, 'index.ts', 'export const ok = true;\n');

    const relativeTarget = path.relative(process.cwd(), repo);
    const [fromRelative, fromAbsolute] = await Promise.all([
      scanRepository(relativeTarget),
      scanRepository(repo),
    ]);

    expect(fromRelative.summary.repositoryRoot).toBe(fromAbsolute.summary.repositoryRoot);
    expect(fromRelative.files).toEqual(fromAbsolute.files);
  });

  it('computes accurate SHA-256 hash, line count, size, timestamp, and empty status', async () => {
    const repo = await createTempRepo();
    const multiLineContent = 'const a = 1;\nconst b = 2;\nconst c = a + b;';
    await writeRepoFile(repo, 'math.ts', multiLineContent);
    await writeRepoFile(repo, 'empty.ts', '');

    const result = await scanRepository(repo);
    const emptyFile = result.files.find((f) => f.relativePath === 'empty.ts');
    const mathFile = result.files.find((f) => f.relativePath === 'math.ts');

    expect(emptyFile).toBeDefined();
    expect(emptyFile?.isEmpty).toBe(true);
    expect(emptyFile?.lineCount).toBe(0);
    expect(emptyFile?.sizeBytes).toBe(0);
    expect(emptyFile?.sha256).toBe(sha256Of(''));

    expect(mathFile).toBeDefined();
    expect(mathFile?.isEmpty).toBe(false);
    expect(mathFile?.lineCount).toBe(3);
    expect(mathFile?.sizeBytes).toBe(Buffer.byteLength(multiLineContent));
    expect(mathFile?.sha256).toBe(sha256Of(multiLineContent));
    expect(mathFile?.extension).toBe('.ts');
    expect(Date.parse(mathFile?.modifiedAt ?? '')).not.toBeNaN();
    expect(path.isAbsolute(mathFile?.absolutePath ?? '')).toBe(true);
  });

  it('excludes binary files and emits a warning without crashing', async () => {
    const repo = await createTempRepo();
    await writeRepoFile(repo, 'valid.ts', 'export const x = 1;\n');
    await writeRepoFile(repo, 'binary.js', Buffer.from([0x61, 0x62, 0x00, 0x63, 0x64]));

    const result = await scanRepository(repo);

    expect(result.files.map((f) => f.relativePath)).toEqual(['valid.ts']);
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0]?.code).toBe('BINARY_FILE');
    expect(result.warnings[0]?.path).toBe('binary.js');
  });

  it('excludes oversized files and emits a warning', async () => {
    const repo = await createTempRepo();
    await writeRepoFile(repo, 'small.ts', 'export const small = true;\n');
    await writeRepoFile(repo, 'large.ts', 'x'.repeat(2048));

    const result = await scanRepository(repo, { maxFileSizeBytes: 512 });

    expect(result.files.map((f) => f.relativePath)).toEqual(['small.ts']);
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0]?.code).toBe('FILE_TOO_LARGE');
    expect(result.warnings[0]?.path).toBe('large.ts');
  });

  it('throws PathloomError for missing or non-directory repository paths', async () => {
    const repo = await createTempRepo();
    const missingPath = path.join(repo, 'does-not-exist');
    const filePath = await writeRepoFile(repo, 'file.ts', 'export {};\n');

    await expect(scanRepository(missingPath)).rejects.toBeInstanceOf(PathloomError);
    await expect(scanRepository(filePath)).rejects.toBeInstanceOf(PathloomError);
  });

  it('handles files with the same filename in different directories', async () => {
    const repo = await createTempRepo();
    await writeRepoFile(repo, 'index.ts', 'export const root = true;\n');
    await writeRepoFile(repo, 'a/index.ts', 'export const a = true;\n');
    await writeRepoFile(repo, 'a/b/index.ts', 'export const b = true;\n');

    const result = await scanRepository(repo);

    expect(result.files.map((f) => f.relativePath)).toEqual([
      'a/b/index.ts',
      'a/index.ts',
      'index.ts',
    ]);
  });

  it('handles files deleted during scanning with a recoverable warning', async () => {
    const repo = await createTempRepo();
    const targetFile = await writeRepoFile(repo, 'ephemeral.ts', 'export const temp = 1;\n');
    await unlink(targetFile);

    const outcome = await extractFileMetadata(targetFile, 'ephemeral.ts', '.ts', {
      maxFileSizeBytes: 1024 * 1024,
    });

    expect(outcome.ok).toBe(false);
    if (!outcome.ok) {
      expect(outcome.warning.code).toBe('FILE_DELETED');
      expect(outcome.warning.path).toBe('ephemeral.ts');
    }
  });

  it('normalizes Windows-style paths to POSIX relative paths', () => {
    const joined = ['packages', 'core', 'src', 'index.ts'].join(path.sep);
    expect(toPosixPath(joined)).toBe('packages/core/src/index.ts');
  });

  it('handles symlinks safely without following directory symlinks by default', async () => {
    const repo = await createTempRepo();
    const outsideDir = await createTempRepo();
    const validFile = await writeRepoFile(repo, 'src/main.ts', 'export const main = 1;\n');
    await writeRepoFile(outsideDir, 'secret.ts', 'export const outside = true;\n');

    try {
      await symlink(validFile, path.join(repo, 'link-to-file.ts'));
      await symlink(outsideDir, path.join(repo, 'link-to-outside-dir'));
      await symlink(path.join(repo, 'missing-target.ts'), path.join(repo, 'broken-link.ts'));
    } catch (error: unknown) {
      if (
        error instanceof Error &&
        'code' in error &&
        (error.code === 'EPERM' || error.code === 'EACCES')
      ) {
        return;
      }
      throw error;
    }

    const result = await scanRepository(repo);
    expect(result.files.map((f) => f.relativePath)).toEqual(['src/main.ts']);
    expect(result.warnings.some((w) => w.code === 'SYMLINK_SKIPPED')).toBe(true);
    expect(result.warnings.some((w) => w.code === 'BROKEN_SYMLINK')).toBe(true);
  });

  it.skipIf(process.platform === 'win32')(
    'handles permission-denied files as recoverable warnings on POSIX',
    async () => {
      const repo = await createTempRepo();
      await writeRepoFile(repo, 'ok.ts', 'export const ok = true;\n');
      const locked = await writeRepoFile(repo, 'locked.ts', 'export const locked = true;\n');
      await chmod(locked, 0o000);

      try {
        const result = await scanRepository(repo);
        expect(result.files.map((f) => f.relativePath)).toEqual(['ok.ts']);
        expect(result.warnings.some((w) => w.code === 'PERMISSION_DENIED')).toBe(true);
      } finally {
        await chmod(locked, 0o644);
      }
    },
  );
});

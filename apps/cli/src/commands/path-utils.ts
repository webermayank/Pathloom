import path from 'node:path';

export function resolveCliTargetPath(targetPath: string): string {
  const initCwd = process.env['INIT_CWD'];
  const baseDir = initCwd && initCwd.length > 0 ? initCwd : process.cwd();
  return path.resolve(baseDir, targetPath);
}

import { cpSync, existsSync, rmSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const cliRoot = path.resolve(import.meta.dirname, '..');
const sourceDir = path.resolve(cliRoot, '..', 'dashboard', 'dist');
const targetDir = path.join(cliRoot, 'dashboard-dist');

if (!existsSync(sourceDir)) {
  throw new Error(
    `Dashboard build not found at ${sourceDir}. Run "pnpm --filter @pathloom/dashboard build" first.`,
  );
}

rmSync(targetDir, { recursive: true, force: true });
cpSync(sourceDir, targetDir, { recursive: true });
process.stdout.write(`Copied dashboard assets to ${targetDir}\n`);

#!/usr/bin/env node
import { PathloomError } from '@pathloom/shared';
import { runCli } from './cli.js';

runCli(process.argv).catch((error: unknown) => {
  const message =
    error instanceof PathloomError || error instanceof Error ? error.message : String(error);
  process.stderr.write(`Error: ${message}\n`);
  process.exitCode = 1;
});
